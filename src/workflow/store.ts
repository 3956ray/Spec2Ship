import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { active, applyReply, roles, type Run } from './graph.ts';
import { handoffName, renderHandoff } from './handoff.ts';

function runPath(root: string, id: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(id)) throw Error('Invalid run ID');
  return resolve(root, id);
}

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

function recordName(revision: number) {
  return `record-${revision}.json`;
}

export async function startRun(root: string, id: string, task: string, context: string, manifest?: string) {
  if (!task.trim()) throw Error('Expected a task');
  const dir = runPath(root, id);
  const [notes, index] = await Promise.all([readFile(context), manifest ? readFile(manifest) : null]);
  if (!notes.toString('utf8').trim()) throw Error('Context is empty');
  if (index) JSON.parse(index.toString('utf8'));
  await mkdir(root, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(resolve(root), '.starting-'));
  try {
    const run: Run = {
      id, task, stage: 'grok-research', revision: 1, requestId: randomUUID(),
      contextSource: resolve(context), contextDigest: digest(notes),
      manifestDigest: index ? digest(index) : null, history: [],
    };
    await writeFile(join(staging, 'context.md'), notes, { mode: 0o600 });
    if (index) await writeFile(join(staging, 'manifest.json'), index, { mode: 0o600 });
    await writeFile(join(staging, recordName(1)), JSON.stringify(run, null, 2), { mode: 0o600 });
    await writeFile(join(staging, handoffName(run)), renderHandoff(run, dir), { mode: 0o600 });
    await rename(staging, dir);
    return describe(run, dir);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function loadRun(dir: string): Promise<Run> {
  const files = await readdir(dir);
  const revisions = files.flatMap(name => {
    const match = /^record-(\d+)\.json$/.exec(name);
    return match ? [Number(match[1])] : [];
  });
  if (!revisions.length) throw Error('No workflow record in run directory');
  const revision = Math.max(...revisions);
  const run: Run = JSON.parse(await readFile(join(dir, recordName(revision)), 'utf8'));
  if (run.revision !== revision || run.history.length + 1 !== revision)
    throw Error('Workflow record has inconsistent revision');
  const notes = await readFile(join(dir, 'context.md'));
  if (digest(notes) !== run.contextDigest) throw Error('Context snapshot digest mismatch');
  if (run.manifestDigest) {
    const manifest = await readFile(join(dir, 'manifest.json'));
    if (digest(manifest) !== run.manifestDigest) throw Error('Manifest snapshot digest mismatch');
  }
  return run;
}

async function describe(run: Run, dir: string) {
  const handoff = active(run.stage) ? join(dir, handoffName(run)) : null;
  if (handoff) {
    const temp = join(dir, `.handoff-${randomUUID()}`);
    try {
      await writeFile(temp, renderHandoff(run, dir), { mode: 0o600, flag: 'wx' });
      await rename(temp, handoff);
    } finally {
      await rm(temp, { force: true });
    }
  }
  return {
    id: run.id, task: run.task, stage: run.stage, revision: run.revision, requestId: run.requestId,
    role: active(run.stage) ? roles[run.stage] : null, handoff, record: join(dir, recordName(run.revision)),
  };
}

export async function status(root: string, id: string) {
  const dir = runPath(root, id);
  return describe(await loadRun(dir), dir);
}

export async function submit(root: string, id: string, response: unknown) {
  const dir = runPath(root, id);
  const prior = await loadRun(dir);
  const run = await applyReply(prior, response);
  const temp = join(dir, `.submitting-${randomUUID()}`);
  await writeFile(temp, JSON.stringify(run, null, 2), { flag: 'wx', mode: 0o600 });
  try {
    // Atomic publish-if-absent: only one reporter can consume a pending request.
    await link(temp, join(dir, recordName(run.revision)));
  } finally {
    await unlink(temp);
  }
  return describe(run, dir);
}
