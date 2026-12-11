import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const release = new URL('../web/resources/release/', import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, release), 'utf8'));
type Claim = { outcome: string; label: string; status: string };

test('every customer report replays byte for byte, with cited evidence covered by its digest', () => {
  const root = new URL('../', import.meta.url);
  execFileSync(process.execPath, ['scripts/build-release-data.mjs', '--check'], { cwd: root });
  const catalog = read('catalog.json');
  assert.equal(catalog.defaultReport, 'mainnet-refund');
  for (const entry of catalog.reports) {
    const report = read(entry.file);
    assert.equal(report.id, entry.id);
    assert.deepEqual(entry.subject, report.subject);
    for (const source of report.sources) {
      if (source.external) continue;
      const digest = createHash('sha256').update(readFileSync(new URL(source.url, release))).digest('hex');
      assert.equal(digest, source.sha256, source.id);
    }
  }
});

test('signed report data distinguishes missing balances from zero and limits ME ID to its two registered accounts', () => {
  const identity = read('reports/mainnet-meid.json');
  assert.equal(identity.subject.kind, 'me-id');
  assert.equal(identity.relatedReports.length, 2);
  const addressReports = identity.relatedReports.map(({ id }: { id: string }) => read('reports/' + id + '.json'));
  assert.equal(identity.claims.find((c: Claim) => c.label === '原生银行余额').outcome, '3,989,812 umec');
  const child = addressReports.find((r: {id: string}) => r.id === 'mainnet-bound-sub');
  assert.equal(child.claims.find((c: Claim) => c.label === '原生银行余额').outcome, '0 umec');
  assert.equal(child.claims.find((c: Claim) => c.label === '原生活期质押').status, 'missing');
});

test('synthetic limits, task compliance and conflicting findings remain independent', () => {
  const get = (report: string, label: string) => {
    const fixture = read('reports/demo-' + report + '.json');
    assert.equal(fixture.kind, 'synthetic');
    return fixture.claims.find((item: Claim) => item.label === label);
  };
  assert.equal(get('missing', '按客户指令履约').status, 'missing');
  assert.equal(get('match', '按客户指令履约').outcome, '已完成');
  assert.equal(get('deviation', '授权范围').outcome, '授权范围内');
  assert.equal(get('deviation', '指令金额').outcome, '多付 10,000 USDC');
  assert.equal(get('deviation', '按客户指令履约').outcome, '待评');
  assert.equal(get('over-limit', '授权范围').outcome, '超出授权上限');
  assert.equal(get('conflict', '按客户指令履约').status, 'conflict');
});
