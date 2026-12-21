import assert from 'node:assert/strict';
import test from 'node:test';
import { passportSubjectKey, reportDigest } from '../src/evm/commitment.ts';

test('address and identity commitments are domain separated across networks and scopes', () => {
  const address = { kind: 'address', value: '0x0000000000000000000000000000000000000010' } as const;
  const key = passportSubjectKey('eip155:400', address);
  assert.notEqual(key, passportSubjectKey('eip155:1', address));
  assert.notEqual(key, passportSubjectKey('eip155:400', { ...address, kind: 'me-id' }));
  assert.throws(() => passportSubjectKey('eip155:400', { ...address, value: 'invalid' }));
});

test('one additional byte changes the anchored report', () => {
  assert.notEqual(reportDigest(Buffer.from('{}')), reportDigest(Buffer.from('{}\n')));
});
