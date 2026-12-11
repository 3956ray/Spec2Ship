import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyAddressReport, indexActivityEvidence } from '../src/passport/activity-classification.ts';

const coverage = {
  firstTime: '2026-12-10T02:00:00Z', lastTime: '2026-12-10T03:00:00Z',
  windowMessageTypes: 3, supportedMessageTypes: 2,
  windowMessages: 4, supportedMessages: 3, unsupportedMessages: 1,
};
const selfTransfer = {
  hash: 'tx-1', index: 0, height: 17, code: 0, type: '/cosmos.bank.v1beta1.MsgSend',
  roles: { from_address: 'subject', to_address: 'subject' },
};
const issueCredential = {
  hash: 'tx-1', index: 1, height: 17, code: 0, type: '/metaearth.kyc.MsgCreateSBT',
  roles: { issuer: 'subject' },
};
const receipt = { txHash: 'tx-1', messageIndex: 0, result: 'confirmed' as const };
const observed = {
  action: 'payment_sent', distinctTx: 1,
  messageResults: { confirmed: 1, failed: 0, unknown: 0 }, evidence: [receipt],
};

test('one transaction can contain multiple categories and one self-transfer has two address roles', () => {
  const report = {
    address: 'subject', distinctMatchedTx: 1, activities: [
      observed, { ...observed, action: 'payment_received' },
      { ...observed, action: 'sbt_creation', evidence: [{ ...receipt, messageIndex: 1 }] },
    ],
  };
  const result = classifyAddressReport(report, indexActivityEvidence([selfTransfer, issueCredential]), coverage);
  const groups = result.classification.groups;
  assert.deepEqual(groups.map(item => [item.id, item.distinctTx, item.messageCount]), [
    ['funds', 1, 1], ['identity', 1, 1], ['staking', 0, 0], ['protocol', 0, 0],
  ]);
  assert.deepEqual(groups[0]?.messageResults, { confirmed: 1, failed: 0, unknown: 0 });
  assert.deepEqual(result.activities.map(item => item.evidence[0]?.role), ['from_address', 'to_address', 'issuer']);
  assert.equal(result.distinctMatchedTx, 1);
  assert.equal(result.classification.fulfillment, null);
  assert.equal(result.classification.security, null);
});

test('future actions with verified address roles remain visible until classified', () => {
  const source = { ...selfTransfer, type: '/example.MsgSubmit', roles: { signer: 'subject', contract: 'contract-id' } };
  const report = { address: 'subject', distinctMatchedTx: 1, activities: [{ ...observed, action: 'submit' }] };
  const result = classifyAddressReport(report, indexActivityEvidence([source]), coverage);
  assert.equal(result.classification.groups.at(-1)?.id, 'unclassified');
  assert.equal(result.classification.groups.at(-1)?.messageCount, 1);
  assert.equal(result.classification.coverage.unsupportedMessages, 1);
  assert.equal(result.activities[0]?.evidence[0]?.contractAddress, 'contract-id');
});

test('missing evidence or incorrect attribution cannot enter an address report', () => {
  const report = { address: 'subject', distinctMatchedTx: 1, activities: [observed] };
  assert.throws(() => classifyAddressReport(report, indexActivityEvidence([]), coverage), /Missing source/);
  const incoming = { ...selfTransfer, roles: { from_address: 'other', to_address: 'subject' } };
  assert.throws(() => classifyAddressReport(report, indexActivityEvidence([incoming]), coverage), /Unexpected address role/);
});
