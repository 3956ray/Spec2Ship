import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeCandyRefund } from '../src/passport/refund.ts';

function receipt(): Parameters<typeof decodeCandyRefund>[0] {
  return JSON.parse(readFileSync(new URL('../web/resources/release/evidence/refund.json', import.meta.url), 'utf8'));
}

test('one observed refund joins the business and transfer events and preserves three roles', () => {
  const source = receipt();
  const action = decodeCandyRefund(source);
  assert.equal(action.category, 'funds');
  assert.equal(action.amount, '100000000');
  assert.equal(action.asset, 'umec');
  assert.equal(action.id, [source.chainId, source.tx.txHash, source.tx.messageIndex].join('/'));
  assert.equal(new Set([action.operator, action.payer, action.recipient]).size, 3);
});

test('a mismatched payment, duplicate transfer or ambiguous attribute cannot confirm a refund', () => {
  const source = receipt();
  const transfer = source.tx.events.find(event => event.type === 'transfer')!;
  const amount = transfer.attributes.find(attr => attr.key === 'amount')!;
  amount.value = '1umec';
  assert.throws(() => decodeCandyRefund(source));
  amount.value = '100000000umec';
  source.tx.events.push(transfer);
  assert.throws(() => decodeCandyRefund(source));
  source.tx.events.pop();
  transfer.attributes.push({ key: 'recipient', value: 'other' });
  assert.throws(() => decodeCandyRefund(source));
});

test('reverts, other deployments and contract revisions and stale state remain unconfirmed', () => {
  const source = receipt();
  source.tx.code = 3;
  assert.throws(() => decodeCandyRefund(source));
  source.tx.code = 0;
  const original = source.tx.message.contract;
  source.tx.message.contract = 'unrecognized';
  assert.throws(() => decodeCandyRefund(source));
  source.tx.message.contract = original;
  source.contractInfo.response.contract_info.code_id = '4';
  assert.throws(() => decodeCandyRefund(source));
  source.contractInfo.response.contract_info.code_id = '3';
  source.contractInfo.servedHeight = String(source.tx.height + 1);
  assert.throws(() => decodeCandyRefund(source));
});
