import type { Execution, Snapshot, TransferTerms } from '../../src/passport/model.ts';

const txUrl = 'https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/';
const grantHash = '76CC15567CA145D6E6CC3968A1AA1605BD49E05146ABC39FFD2C470465539F71';
const executionHash = '72DF3726FE94F0618AA8756CB08035DDEEDC9A89D0E7F49AA9132166068308F5';
const owner = 'me1hxf7vagxkklc59wgs4h7nudc5ts0nrnrglaw7c';
const executor = 'me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7';
const recipient = 'me1kv3fdfgat9ezqzlt2h0ahcnqtqwnnslyap443a';
const payment = { recipient, asset: 'umec', amount: 5_000_000n };

// Reviewed transcription of the inner MsgSend and matching transfer event at authz_msg_index=0.
export const testnet: Snapshot = {
  label: 'archived-testnet-example',
  network: 'mechain_400-1',
  throughHeight: 5_488_828,
  addresses: [owner, executor, recipient],
  identities: [],
  bindings: [],
  executions: [
    {
      id: executionHash + '/0/0',
      source: txUrl + executionHash,
      height: 5_488_828,
      owner,
      executor,
      submitted: payment,
      received: payment,
      receipt: 'settled',
      grant: {
        source: txUrl + grantHash,
        owner,
        delegate: executor,
        recipient,
        asset: 'umec',
        remainingAllowance: 10_000_000n,
      },
    },
  ],
};

const demoPayment: TransferTerms = { recipient: 'wallet-c', asset: 'demo-usdc', amount: 5_000_000n };

function demoExecution(id: string, height: number, address: string): Execution {
  return {
    id,
    source: 'fixture:receipt/' + id,
    height,
    owner: 'wallet-a',
    executor: address,
    submitted: demoPayment,
    received: demoPayment,
    receipt: 'settled',
    grant: {
      source: 'fixture:grant/' + id,
      owner: 'wallet-a',
      delegate: address,
      recipient: 'wallet-c',
      asset: demoPayment.asset,
      remainingAllowance: 10_000_000n,
    },
  };
}

export const demo: Snapshot = {
  label: 'synthetic-task-examples',
  network: 'demo',
  throughHeight: 120,
  addresses: ['wallet-a', 'wallet-b', 'wallet-b2', 'wallet-c'],
  identities: ['id-b'],
  bindings: [
    { identity: 'id-b', address: 'wallet-b', fromHeight: 100, source: 'fixture:binding/b' },
    { identity: 'id-b', address: 'wallet-b2', fromHeight: 104, source: 'fixture:binding/b2' },
  ],
  executions: [
    demoExecution('before-binding', 99, 'wallet-b'),
    {
      ...demoExecution('payment-1', 101, 'wallet-b'),
      task: {
        id: 'issuer-a/job-1',
        owner: 'wallet-a',
        executor: 'wallet-b',
        acceptedHeight: 100,
        source: 'fixture:accepted/job-1',
        terms: demoPayment,
        deadlineHeight: 110,
      },
    },
    {
      ...demoExecution('payment-2', 105, 'wallet-b2'),
      task: {
        id: 'issuer-a/job-2',
        owner: 'wallet-a',
        executor: 'wallet-b2',
        acceptedHeight: 104,
        source: 'fixture:accepted/job-2',
        terms: { ...demoPayment, amount: 8_000_000n },
        deadlineHeight: 110,
        failureFinding: { source: 'fixture:reconciled/job-2', height: 115 },
      },
    },
  ],
};
