import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Document } from '@langchain/core/documents';

const usage = 'node scripts/workflow/find-source.mjs MANIFEST QUERY [--group GROUP] [--workspace DIR]';
const readable = new Set(['.md', '.txt', '.json', '.html', '.ts', '.js', '.sol', '.py', '.svg']);

async function loadSource(root, entry) {
  if (typeof entry.path !== 'string' || !entry.path || path.isAbsolute(entry.path) ||
      entry.path.split('/').includes('..') || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
    throw new Error('Invalid source path or SHA-256 in manifest');
  }
  const file = await realpath(path.join(root, entry.path));
  if (!file.startsWith(root + path.sep)) throw new Error('Indexed file is outside the workspace');
  const bytes = await readFile(file);
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
    throw new Error('Source changed since the index was built');
  }
  return readable.has(path.extname(file).toLowerCase()) ? bytes.toString('utf8') : '';
}

async function findSources(manifestPath, query, group, workspace) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.pathBase !== '..' || !Array.isArray(manifest.files)) {
    throw new Error('Expected a project source manifest (schemaVersion 1, pathBase "..")');
  }
  const root = await realpath(workspace ?? path.resolve(path.dirname(manifestPath), manifest.pathBase));
  const needle = query.toLowerCase();
  const matches = [];
  const skipped = [];
  for (const entry of manifest.files) {
    if (group && group !== entry.group) continue;
    try {
      const body = await loadSource(root, entry);
      const offset = body.toLowerCase().indexOf(needle);
      const pathMatch = entry.path.toLowerCase().includes(needle);
      if (!pathMatch && offset === -1) continue;
      const start = Math.max(0, offset - 60);
      const preview = body.slice(start, start + 180).replace(/\s+/g, ' ').trim();
      const score = Number(pathMatch) * 4 + Number(path.extname(entry.path) === '.md') * 2 + Number(offset >= 0);
      matches.push({ score, document: new Document({
        pageContent: preview, metadata: { source: entry.path, group: entry.group, sha256: entry.sha256 },
      }) });
    } catch (error) {
      skipped.push({ source: entry.path, reason: error.message });
    }
  }
  matches.sort((a, b) => b.score - a.score ||
    a.document.metadata.source.length - b.document.metadata.source.length ||
    a.document.metadata.source.localeCompare(b.document.metadata.source));
  const seen = new Set();
  const results = [];
  for (const { document } of matches) {
    if (seen.has(document.metadata.sha256)) continue;
    seen.add(document.metadata.sha256);
    results.push({ ...document.metadata, preview: document.pageContent });
    if (results.length === 6) break;
  }
  return { results, skipped };
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { group: { type: 'string' }, workspace: { type: 'string' }, help: { type: 'boolean' } },
  });
  if (values.help) console.log(usage);
  else {
    const [manifest, query] = positionals;
    if (positionals.length !== 2 || !manifest || !query?.trim()) throw new Error(usage);
    const hits = await findSources(path.resolve(manifest), query.trim(), values.group, values.workspace);
    console.log(JSON.stringify(hits, null, 2));
    if (hits.skipped.length) process.exitCode = 2;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
