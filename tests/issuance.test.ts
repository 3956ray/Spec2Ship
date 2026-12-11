import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { Wallet } from 'ethers';
import { publish, verifyBundle } from '../src/issuance/registry.ts';
import { verifyPortableReport } from '../src/issuance/portable.ts';

const historicalReport = await readFile(new URL('../web/resources/beta-executor-passport.json', import.meta.url));
const samplePdf = Buffer.from('%PDF-1.7\n% test attachment');

async function setup(t: TestContext) {
  const registry = await mkdtemp(join(tmpdir(), 'spec2ship-issuer-'));
  t.after(() => rm(registry, { recursive: true, force: true }));
  const signer = Wallet.createRandom();
  return { registry, signer, purpose: 'pilot', reportId: 'review-01', reason: '',
    expectedRevision: 0, action: 'issue', report: historicalReport } as const;
}

test('verified report separates authority, expiry and signed file integrity', async t => {
  const input = await setup(t);
  const original = await publish({ ...input, pdf: samplePdf });
  const lookup = () => verifyBundle(original.directory, original.issuer, input.registry);
  const verified = await lookup();
  assert.equal(verified.status, 'active');
  assert.equal((await verifyBundle(original.directory, original.issuer)).status, 'unverified');
  assert.equal((await verifyBundle(original.directory, original.issuer, input.registry, verified.expiresAt)).status, 'expired');
  await assert.rejects(verifyBundle(original.directory, Wallet.createRandom().address, input.registry), /issuer/);
  await writeFile(join(original.directory, 'report.pdf'), Buffer.concat([samplePdf, Buffer.from('\n')]));
  await assert.rejects(lookup(), /digest/);
  await writeFile(join(original.directory, 'report.pdf'), samplePdf);
  await writeFile(join(original.directory, 'report.json'), Buffer.concat([historicalReport, Buffer.from('\n')]));
  await assert.rejects(lookup(), /digest/);
});

test('correction supersedes its predecessor; revocation invalidates every version for current use', async t => {
  const input = await setup(t);
  const one = await publish(input);
  const snapshotOne = JSON.parse(await readFile(join(one.directory, 'receipt.json'), 'utf8'));
  const report = Buffer.from(JSON.stringify({ ...JSON.parse(historicalReport.toString()), ruleVersion: 'delegated-transfer/2' }));
  const correction = { ...input, report, action: 'correct', expectedRevision: 1, reason: 'Reclassified under revision 2' } as const;
  const two = await publish(correction);
  assert.equal((await verifyBundle(one.directory, one.issuer, input.registry)).status, 'superseded');
  assert.equal((await verifyBundle(two.directory, one.issuer, input.registry)).status, 'active');
  const portable = verifyPortableReport(snapshotOne, historicalReport, undefined, one.issuer, [snapshotOne]);
  assert.equal(portable.snapshotStatus, 'active');
  assert.equal(portable.status, 'unverified');
  const snapshotTwo = JSON.parse(await readFile(join(two.directory, 'receipt.json'), 'utf8'));
  assert.equal(verifyPortableReport(snapshotOne, historicalReport, undefined, one.issuer,
    [snapshotOne, snapshotTwo]).snapshotStatus, 'superseded');
  await assert.rejects(publish(correction), /revision/);
  const { report: _, ...withoutFiles } = input;
  await publish({ ...withoutFiles, action: 'revoke', expectedRevision: 2, reason: 'Source withdrawn' });
  assert.equal((await verifyBundle(one.directory, one.issuer, input.registry)).status, 'revoked');
  assert.equal((await verifyBundle(two.directory, one.issuer, input.registry)).status, 'revoked');
  await assert.rejects(publish({ ...correction, expectedRevision: 3 }), /history/);
  const revocation = join(input.registry, input.reportId, '3', 'receipt.json');
  const tampered = JSON.parse(await readFile(revocation, 'utf8'));
  tampered.message.reason = 'A changed reason';
  await writeFile(revocation, JSON.stringify(tampered));
  const uncertain = await verifyBundle(one.directory, one.issuer, input.registry);
  assert.equal(uncertain.signatureValid, true);
  assert.equal(uncertain.status, 'unverified');
});

test('rejects path and subject substitution and publishes at most one concurrent next revision', async t => {
  const input = await setup(t);
  await assert.rejects(publish({ ...input, reportId: '../wrong' }), /ID/);
  const concurrent = await Promise.allSettled([publish(input), publish(input)]);
  assert.equal(concurrent.filter(result => result.status === 'fulfilled').length, 1);
  const changed = JSON.parse(historicalReport.toString());
  await assert.rejects(publish({ ...input, report: Buffer.from(JSON.stringify({ ...changed, id: 'another-family' })),
    action: 'correct', reason: 'Wrong report family', expectedRevision: 1 }), /Embedded report ID/);
  changed.subject.value = 'unrelated subject';
  await assert.rejects(publish({ ...input, report: Buffer.from(JSON.stringify(changed)), action: 'correct',
    reason: 'A different subject', expectedRevision: 1 }), /history or subject/);
  const original = join(input.registry, input.reportId, '1');
  assert.equal((await verifyBundle(original, input.signer.address, input.registry)).status, 'active');
});
