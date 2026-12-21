import assert from 'node:assert/strict';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { testnet } from '../fixtures/protocol/delegation.ts';
import { buildPassport } from '../src/passport/report.ts';
import { classifyAddressReport, indexActivityEvidence } from '../src/passport/activity-classification.ts';

const pageRoot = new URL('./', import.meta.url);
const evidenceRoot = new URL('../../Risk-Passport-研究/ME主网600区块测试/', pageRoot);
function readEvidence(name) {
  return JSON.parse(readFileSync(new URL(name, evidenceRoot), 'utf8'));
}
const run = readEvidence('核验结果.json');
const sample = readEvidence('样本.json');
assert.equal(sample.chain, run.chain);
assert.equal(sample.first, run.first);
assert.equal(sample.last, run.last);
const sourceRows = indexActivityEvidence(sample.rows);
assert.equal(sourceRows.size, run.matchedMessages);
const histogram = Object.entries(run.messageTypeHistogram);
const supportedTypes = new Set(run.supportedMessageTypes);
const decoded = histogram.filter(([type]) => supportedTypes.has(type));
const coverage = {
  firstTime: run.firstTime,
  lastTime: run.lastTime,
  windowMessageTypes: histogram.length,
  supportedMessageTypes: decoded.length,
  windowMessages: run.chainMessages,
  supportedMessages: decoded.reduce((sum, [, count]) => sum + count, 0),
  unsupportedMessages: run.unsupportedMessages,
};
assert.equal(coverage.windowMessages, coverage.supportedMessages + coverage.unsupportedMessages);
const passports = readEvidence('五份Passport.json').map(passport => {
  assert.equal(passport.chain, run.chain);
  assert.equal(passport.fromHeight, run.first);
  assert.equal(passport.throughHeight, run.last);
  return classifyAddressReport(passport, sourceRows, coverage);
});
const allEvidence = passports.flatMap(passport => passport.activities.flatMap(activity => activity.evidence));
assert.equal(new Set(allEvidence.map(record => record.txHash + '/' + record.messageIndex)).size, sourceRows.size);
assert.equal(new Set(allEvidence.map(record => record.txHash)).size, run.matchedDistinctTransactions);
const profiles = Object.fromEntries(Object.entries(run.perAddress).map(([role, data]) => [data.address, role]));
assert.deepEqual(new Set(passports.map(item => item.address)), new Set(Object.keys(profiles)));
// The reviewed case has one inner payment. Pin its ID so a later snapshot cannot silently replace it.
const caseId = '72DF3726FE94F0618AA8756CB08035DDEEDC9A89D0E7F49AA9132166068308F5/0/0';
const payment = testnet.executions.find(item => item.id === caseId);
assert.ok(payment && payment.receipt === 'settled');
const executorReport = buildPassport(testnet, {kind: 'address', value: payment.executor});
const snapshot = {
  chain: run.chain,
  blocks: run.blocks,
  first: run.first,
  last: run.last,
  transactions: run.distinctTransactions,
  matchedTransactions: run.matchedDistinctTransactions,
  betaPayment: {
    network: testnet.network,
    owner: payment.owner,
    executor: payment.executor,
    recipient: payment.received.recipient
  },
  profiles,
  passports
};
// A classic script keeps both the desktop file and served views available offline.
writeFileSync(new URL('assets/lookup-snapshot.js', pageRoot), 'window.passportSnapshot = ' + JSON.stringify(snapshot) + ';\n');
const jsonReport = JSON.stringify(executorReport, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2);
writeFileSync(new URL('resources/beta-executor-passport.json', pageRoot), jsonReport + '\n');
copyFileSync(new URL('../docs/institution-passport.md', pageRoot), new URL('resources/institution-example.txt', pageRoot));
