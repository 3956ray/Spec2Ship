import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/workflow/find-source.mjs', import.meta.url));

test('local lookup returns verified sources and excludes changed files and paths outside the index root', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'passport-source-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const indexDir = path.join(root, 'handoff');
  mkdirSync(indexDir);
  const manifest = path.join(indexDir, 'sources.json');
  const body = '已到账；缺少任务指令。';
  const sha256 = createHash('sha256').update(body).digest('hex');
  writeFileSync(path.join(root, 'review.md'), body);
  const entry = { path: 'review.md', group: 'review', sha256 };
  function index(entries: (typeof entry)[]) {
    writeFileSync(manifest, JSON.stringify({ schemaVersion: 1, pathBase: '..', files: entries }));
  }
  const lookup = () => spawnSync(process.execPath, [script, manifest, '任务指令', '--group', 'review'], { encoding: 'utf8' });
  index([entry]);
  const ok = lookup();
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout).results, [{ source: 'review.md', group: 'review', sha256, preview: body }]);
  const archive = path.join(indexDir, 'run');
  mkdirSync(archive);
  const frozen = path.join(archive, 'manifest.json');
  writeFileSync(frozen, JSON.stringify({ schemaVersion: 1, pathBase: '..', files: [entry] }));
  const moved = spawnSync(process.execPath, [script, frozen, '任务指令', '--workspace', root], { encoding: 'utf8' });
  assert.equal(moved.status, 0, moved.stderr);
  assert.deepEqual(JSON.parse(moved.stdout), JSON.parse(ok.stdout));
  writeFileSync(path.join(root, 'review.md'), body + '已更正');
  index([entry, { ...entry, path: '../other.md' }]);
  const stale = lookup();
  assert.equal(stale.status, 2);
  const report = JSON.parse(stale.stdout);
  assert.deepEqual(report.results, []);
  assert.deepEqual(report.skipped.map((row: { source: string }) => row.source), ['review.md', '../other.md']);
});
