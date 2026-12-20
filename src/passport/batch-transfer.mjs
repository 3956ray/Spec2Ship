import { isDeepStrictEqual } from 'node:util';
import { lengthFields } from './hub-wire.mjs';

function text(fields, key) {
  const values = fields.get(key);
  if (values?.length !== 1) throw Error('Missing or ambiguous batch field');
  return new TextDecoder('utf-8', { fatal: true }).decode(values[0]);
}

function account(bytes) {
  const fields = lengthFields(bytes);
  const coins = (fields.get(2) ?? []).map(raw => {
    const coin = lengthFields(raw);
    return { denom: text(coin, 1), amount: text(coin, 2) };
  });
  if (!coins.length || new Set(coins.map(c => c.denom)).size !== coins.length ||
      coins.some(c => !c.denom || !/^[1-9]\d*$/.test(c.amount))) throw Error('Invalid batch coins');
  return { address: text(fields, 1), coins };
}

function totals(accounts) {
  const result = new Map();
  for (const {coins} of accounts) for (const {denom,amount} of coins) {
    result.set(denom, (result.get(denom) ?? 0n) + BigInt(amount));
  }
  return result;
}

function receiptMatches(events, type, role, accounts, sender) {
  const records = events.filter(event => event.type === type);
  return records.length === accounts.length && records.every(({attributes}, i) => {
    if (!Array.isArray(attributes)) return false;
    const fields = new Map(attributes.map(a => [a.key, a.value]));
    const {address,coins} = accounts[i];
    return fields.size === attributes.length && fields.get(role) === address &&
      fields.get('amount') === coins.map(c => c.amount + c.denom).join(',') &&
      (!fields.has('sender') || fields.get('sender') === sender);
  });
}

// One message may have many outputs. Preserve their original positions, including repeats.
export function batchTransfer({ address, raw, message, events, code, messagesInTx }) {
  const fields = lengthFields(raw.bytes);
  const inputs = (fields.get(1) ?? []).map(account);
  const outputs = (fields.get(2) ?? []).map(account);
  if (!inputs.length || !outputs.length || !isDeepStrictEqual(message.inputs, inputs) ||
      !isDeepStrictEqual(message.outputs, outputs)) throw Error('Decoded batch differs from signed bytes');
  const pays = inputs.some(a => a.address === address);
  const receives = outputs.some(a => a.address === address);
  if (!pays && !receives) return null;
  const sender = inputs.length === 1 ? inputs[0].address : undefined;
  const verified = sender && isDeepStrictEqual(totals(inputs), totals(outputs)) &&
    receiptMatches(events, 'coin_spent', 'spender', inputs) &&
    receiptMatches(events, 'transfer', 'recipient', outputs, sender) &&
    receiptMatches(events, 'coin_received', 'receiver', outputs);
  const outcome = code ? (messagesInTx === 1 ? 'failed' : 'unknown') : verified ? 'confirmed' : 'unknown';
  const relevant = outputs.map((o,outputIndex) => ({...o,outputIndex}))
    .filter(o => (pays && sender) || o.address === address);
  const amounts = outcome === 'confirmed' ? Array.from(totals(relevant), ([denom,n]) => ({denom,amount:String(n)})) : [];
  const roles = [...(pays ? ['付款方'] : []), ...(receives ? ['收款方'] : [])];
  return {
    row: {category:'funds', action:'批量银行转账', roles, outcome, amounts, outputs:relevant},
    evidence: {inputs, outputs, events: events.filter(e => ['coin_spent','transfer','coin_received'].includes(e.type))},
  };
}
