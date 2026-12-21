// Decoder for the local, pinned DemoPayment ABI. Other payment protocols need their own adapter.
import { Interface, type TransactionReceipt } from 'ethers';
import type { Execution } from '../../src/passport/model.ts';

const events = new Interface([
  'event Ordered(address indexed owner,address indexed executor,address recipient,uint256 amount,uint256 deadline)',
  'event Delivered(address indexed executor,address indexed recipient,uint256 amount)',
]);

function eventFrom(receipt: TransactionReceipt, emitter: string, name: string) {
  if (receipt.status !== 1) throw new Error('Expected a successful receipt');
  const topic = events.getEvent(name)!.topicHash;
  const logs = receipt.logs.filter((log) => log.address === emitter && log.topics[0] === topic);
  if (logs.length !== 1) throw new Error('Expected exactly one matching ' + name + ' event');
  const log = logs[0]!;
  return { args: events.decodeEventLog(name, log.data, log.topics), index: log.index };
}

export function decodeDemoPayment(order: TransactionReceipt, delivery: TransactionReceipt): Execution {
  const contract = order.contractAddress;
  if (!contract || delivery.to !== contract || order.blockNumber > delivery.blockNumber) {
    throw new Error('Order and execution do not identify the same payment contract');
  }
  const { args: instruction } = eventFrom(order, contract, 'Ordered');
  const { args: received, index } = eventFrom(delivery, contract, 'Delivered');
  if (
    order.from !== instruction.owner ||
    delivery.from !== instruction.executor ||
    delivery.from !== received.executor
  ) {
    throw new Error('Receipt sender does not match the attributed role');
  }
  const terms = {
    recipient: instruction.recipient,
    asset: 'native',
    amount: instruction.amount as bigint,
  };
  const scope = { owner: order.from, executor: delivery.from };
  return {
    ...scope,
    id: delivery.hash + '/' + index,
    source: delivery.hash,
    height: delivery.blockNumber,
    submitted: terms,
    received: { recipient: received.recipient, asset: 'native', amount: received.amount },
    receipt: 'settled',
    grant: {
      source: order.hash,
      owner: scope.owner,
      delegate: scope.executor,
      recipient: terms.recipient,
      asset: terms.asset,
      remainingAllowance: terms.amount,
    },
    // Signing execute accepts this immutable order and settles it in the same transaction.
    task: {
      id: contract,
      ...scope,
      source: order.hash,
      terms,
      acceptedHeight: delivery.blockNumber,
      deadlineHeight: Number(instruction.deadline),
    },
  };
}
