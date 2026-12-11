import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { promisify } from 'node:util';
import type { Reply } from '../src/workflow/graph.ts';
import { startRun, status, submit } from '../src/workflow/store.ts';

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'passport-workflow-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const context = join(root, 'source.md');
  await writeFile(context, 'Archived research for a local pilot');
  return { root, context };
}

function response(request: Awaited<ReturnType<typeof status>>, options: Partial<Reply> = {}): Reply {
  assert.ok(request.requestId && request.role);
  return {
    requestId: request.requestId, role: request.role, origin: 'fresh', decision: 'done',
    summary: 'Response observed in the project chat', evidence: ['local test receipt'], ...options,
  };
}

test('handoffs persist across invocations, loop to the author and preserve review evidence', async t => {
  const { root, context } = await setup(t);
  const id = 'institution-report';
  const launched = await startRun(root, id, 'Review a bounded report', context);
  await assert.rejects(startRun(root, id, 'Second start', context));
  await writeFile(context, 'Later edits to the original do not change a run');
  assert.equal((await status(root, id)).requestId, launched.requestId);

  const grok = response(launched);
  await assert.rejects(submit(root, id, { ...grok, role: 'antigravity' }), /role/);
  await assert.rejects(submit(root, id, { ...grok, evidence: [] }), /evidence/);
  await assert.rejects(submit(root, id, { ...grok, decision: 'changes_requested' }), /independent/);
  const implementation = await submit(root, id, grok);
  await assert.rejects(submit(root, id, grok), /requestId/);

  const outcomes = await Promise.allSettled([
    submit(root, id, response(implementation)), submit(root, id, response(implementation)),
  ]);
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
  const review = await status(root, id);
  const revise = await submit(root, id, response(review, {
    decision: 'changes_requested', summary: 'Include the cutoff block',
  }));
  assert.equal(revise.role, 'codex');
  assert.match(await readFile(revise.handoff!, 'utf8'), /Include the cutoff block/);
  const secondReview = await submit(root, id, response(revise));
  await assert.rejects(submit(root, id, response(review)), /requestId/);
  const result = await submit(root, id, response(secondReview));
  assert.equal(result.stage, 'completed');
  assert.equal(result.handoff, null);
  assert.equal(JSON.parse(await readFile(result.record, 'utf8')).history.length, 5);
  await assert.rejects(submit(root, id, response(secondReview)), /closed/);
});

test('archived inputs and rehearsals remain labeled at acceptance, changed snapshots block resumption', async t => {
  const { root, context } = await setup(t);
  const manifest = join(root, 'source-index.json');
  await writeFile(manifest, '{}');
  for (const origin of ['fixture', 'historical'] as const) {
    const launched = await startRun(root, origin, 'Check evidence', context, manifest);
    const code = await submit(root, origin, response(launched, { origin }));
    const review = await submit(root, origin, response(code));
    assert.equal((await submit(root, origin, response(review))).stage, 'rehearsed');
    await writeFile(join(root, origin, 'manifest.json'), '{"changed":true}');
    await assert.rejects(status(root, origin), /digest mismatch/);
  }
  await assert.rejects(startRun(root, '../outside', 'Bad run ID', context), /Invalid run ID/);
});

test('CLI resumes from disk in a fresh process with ambient LangSmith tracing disabled', async t => {
  const { root, context } = await setup(t);
  const preloader = join(root, 'watch-fetch.mjs');
  await writeFile(preloader, `
    globalThis.fetch = async () => { process.exitCode = 42; throw Error('Unexpected network call'); };
  `);
  const cli = async (...args: string[]) => {
    const { stdout, stderr } = await promisify(execFile)(process.execPath,
      ['--import', preloader, 'src/workflow/cli.ts', ...args, '--root', root], {
        env: { ...process.env, LANGCHAIN_TRACING: 'true', LANGSMITH_TRACING: 'true' },
      });
    assert.equal(stderr, '');
    return JSON.parse(stdout) as Awaited<ReturnType<typeof status>>;
  };
  const initial = await cli('start', 'desktop', '--task', 'Recheck a payment', '--context', context);
  const reply = join(root, 'reply.json');
  await writeFile(reply, JSON.stringify(response(initial)));
  const next = await cli('submit', 'desktop', '--response', reply);
  assert.deepEqual(await cli('status', 'desktop'), next);
  assert.equal(next.role, 'codex');
});
