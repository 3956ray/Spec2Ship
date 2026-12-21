import assert from 'node:assert/strict';
import test from 'node:test';
import { demo, testnet } from '../fixtures/protocol/delegation.ts';
import { buildPassport } from '../src/passport/report.ts';
import type { AcceptedTask, Execution } from '../src/passport/model.ts';
import { assessFulfillment, checkAuthorization } from '../src/passport/review.ts';

const address = { kind: 'address', value: 'wallet-b' } as const;
const identity = { kind: 'me-id', value: 'id-b' } as const;
const payment = demo.executions.find((item) => item.id === 'payment-1')!;
const task = payment.task!;
const unpaid = demo.executions.find((item) => item.id === 'payment-2')!;
const withTask = (change: Partial<AcceptedTask>): Execution => ({
  ...payment,
  task: { ...task, ...change },
});

test('two scopes share execution facts and respect historical membership', () => {
  const wallet = buildPassport(demo, address);
  const id = buildPassport(demo, identity);
  assert.deepEqual(
    wallet.observations.map((item) => item.id),
    ['before-binding', 'payment-1'],
  );
  assert.deepEqual(
    id.observations.map((item) => item.id),
    ['payment-1', 'payment-2'],
  );
  assert.deepEqual(wallet.observations[1]?.fulfillment, id.observations[0]?.fulfillment);
  assert.equal(id.summary.completedTasks, 1);
  assert.equal(id.summary.attributableFailures, 1);
  assert.equal(id.summary.grade, 'unrated');
  assert.equal(buildPassport(demo, { ...address, value: 'wallet-c' }).observations.length, 0);
  assert.throws(() => buildPassport(testnet, identity), /outside/);
});

test('binding includes its start and excludes its end; conflicts block identity aggregation', () => {
  const binding = { ...demo.bindings[0]!, fromHeight: 101, untilHeight: 102 };
  const snapshot = { ...demo, bindings: [binding] };
  assert.equal(buildPassport(snapshot, identity).observations.length, 1);
  assert.equal(
    buildPassport({ ...snapshot, bindings: [{ ...binding, untilHeight: 101 }] }, identity).observations
      .length,
    0,
  );
  const conflict = { ...snapshot, bindings: [binding, { ...binding, identity: 'id-other' }] };
  assert.throws(() => buildPassport(conflict, identity), /Conflicting identity/);
  assert.equal(buildPassport(conflict, address).observations.length, 2);
});

test('replay is idempotent; contradictory copies cannot silently replace an execution', () => {
  const repeated = { ...demo, executions: [...demo.executions, { ...payment }] };
  assert.deepEqual(buildPassport(repeated, identity), buildPassport(demo, identity));
  const changed = { ...payment, height: 107 };
  assert.throws(
    () => buildPassport({ ...demo, executions: [...demo.executions, changed] }, identity),
    /Conflicting execution/,
  );
});

test('multiple attempts for one task remain pending until reconciled', () => {
  const retry = { ...payment, id: 'retry', height: 108 };
  const report = buildPassport({ ...demo, executions: [payment, retry] }, identity);
  assert.equal(report.summary.eligibleTasks, 0);
  assert.equal(report.summary.pendingObservations, 2);
});

test('reviewed testnet evidence separates allowance, delivery and missing instruction', () => {
  const record = testnet.executions[0]!;
  assert.equal(record.submitted.amount, 5_000_000n);
  assert.equal(record.grant?.remainingAllowance, 10_000_000n);
  assert.equal(checkAuthorization(record), 'within_observed_grant');
  assert.equal(
    assessFulfillment(record, testnet.throughHeight, 1).reason,
    'missing_accepted_instruction',
  );
});

test('a confirmed failure needs matching parties, a closed deadline and a finding visible by cutoff', () => {
  assert.equal(assessFulfillment(unpaid, 110, 1).reason, 'deadline_not_closed');
  assert.equal(assessFulfillment(unpaid, 114, 1).status, 'pending');
  assert.equal(assessFulfillment(unpaid, 115, 1).status, 'failed');
  const early = buildPassport({ ...demo, throughHeight: 114 }, identity);
  assert.equal(
    early.observations.find((item) => item.id === unpaid.id)?.task?.failureFinding,
    undefined,
  );
  assert.equal(assessFulfillment(withTask({ executor: 'another-agent' }), 120, 1).status, 'pending');
  assert.equal(assessFulfillment(withTask({ acceptedHeight: 102 }), 120, 1).status, 'pending');
});

test('actual receipt, not submitted amount, establishes fulfillment; conflicting findings remain pending', () => {
  const short = {
    ...payment,
    receipt: 'settled',
    received: { ...payment.submitted, amount: 1n },
  } as const;
  assert.equal(assessFulfillment(short, 120, 1).status, 'pending');
  const conflict = withTask({ failureFinding: { source: 'fixture:dispute', height: 115 } });
  assert.equal(assessFulfillment(conflict, 120, 1).reason, 'conflicting_evidence');
});

test('authorization checks principal, agent, payee, asset and integer remaining allowance', () => {
  const grant = payment.grant!;
  for (const delta of [
    { owner: 'other' },
    { delegate: 'other' },
    { recipient: 'other' },
    { asset: 'other' },
    { remainingAllowance: payment.submitted.amount - 1n },
  ]) {
    assert.equal(
      checkAuthorization({ ...payment, grant: { ...grant, ...delta } }),
      'outside_observed_grant',
    );
  }
  const { grant: omitted, ...noGrant } = payment;
  assert.equal(checkAuthorization(noGrant), 'unknown');
});
