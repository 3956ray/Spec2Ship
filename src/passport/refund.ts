import assert from 'node:assert/strict';

interface ChainEvent {
  type: string;
  attributes: { key: string; value: string }[];
}

interface RefundEvidence {
  chainId: string;
  tx: {
    http: number; height: number; txHash: string; messageIndex: number; code: number;
    message: { '@type': string; sender: string; contract: string; msg: { refund_candy?: { candy_id: number } } };
    events: ChainEvent[];
  };
  contractInfo: {
    http: number; requestedHeight: number; servedHeight: string;
    response: { address: string; contract_info: { code_id: string } };
  };
}

function oneEvent(events: ChainEvent[], type: string): Map<string, string> {
  const matching = events.filter(event => event.type === type);
  assert.equal(matching.length, 1, 'Expected one unambiguous ' + type + ' event');
  const attributes = matching[0]!.attributes;
  const values = new Map(attributes.map(({ key, value }) => [key, value]));
  assert.equal(attributes.length, values.size, 'Ambiguous event attributes');
  return values;
}

/** This decoder is scoped to the reviewed ME Hub candy deployment and code revision. */
export function decodeCandyRefund({ chainId, tx, contractInfo }: RefundEvidence) {
  const deployment = 'me1qg5ega6dykkxc307y25pecuufrjkxkaggkkxh7nad0vhyhtuhw3shypfn4';
  assert.equal(chainId, 'me-chain');
  assert.equal(tx.http, 200);
  assert.equal(tx.code, 0, 'Reverted transaction cannot establish settlement');
  assert.match(tx.txHash, /^[0-9A-F]{64}$/);
  assert.ok(Number.isSafeInteger(tx.messageIndex) && tx.messageIndex >= 0);
  assert.equal(tx.message['@type'], '/cosmwasm.wasm.v1.MsgExecuteContract');
  assert.equal(tx.message.contract, deployment);
  assert.equal(contractInfo.http, 200);
  assert.equal(contractInfo.requestedHeight, tx.height);
  assert.equal(contractInfo.servedHeight, String(tx.height));
  assert.equal(contractInfo.response.address, deployment);
  assert.equal(contractInfo.response.contract_info.code_id, '3');
  const candyId = tx.message.msg.refund_candy?.candy_id;
  assert.ok(Number.isSafeInteger(candyId));
  const event = oneEvent(tx.events, 'wasm-refund_candy');
  const transfer = oneEvent(tx.events, 'transfer');
  assert.equal(event.get('_contract_address'), deployment);
  assert.equal(event.get('candy_id'), String(candyId));
  assert.equal(event.get('method'), 'execute_refund');
  const amount = event.get('amount');
  const asset = event.get('denom');
  const recipient = event.get('to');
  assert.ok(amount && /^[1-9][0-9]*$/.test(amount));
  assert.ok(asset && recipient && tx.message.sender);
  assert.equal(transfer.get('amount'), amount + asset);
  assert.equal(transfer.get('sender'), deployment);
  assert.equal(transfer.get('recipient'), recipient);
  return {
    id: [chainId, tx.txHash, tx.messageIndex].join('/'),
    category: 'funds' as const, action: 'contract_refund' as const, amount, asset,
    operator: tx.message.sender, payer: deployment, recipient,
  };
}
