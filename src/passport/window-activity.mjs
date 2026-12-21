import { isDeepStrictEqual } from 'node:util';
import { supportedAddressRoles } from './activity-classification.ts';
import { decodeBankMessage, decodeStake, lengthFields } from './hub-wire.mjs';
import { batchTransfer } from './batch-transfer.mjs';

const bankType = '/cosmos.bank.v1beta1.MsgSend';
const executeType = '/cosmwasm.wasm.v1.MsgExecuteContract';
const actions = {
  kyc_approval: ['身份审批','签发方','new_kyc'],
  sbt_creation: ['身份凭证签发','签发方','create_sbt'],
  kyc_update: ['身份登记更新','签发方','update'],
  fixed_deposit: ['定期质押','质押账户','fixed_deposit'],
  reward_withdrawal: ['领取质押奖励','委托质押账户','withdraw_delegator_reward'],
  rollapp_state_submission: ['提交 Rollapp 状态','提交账户','state_update'],
};

function transfer(events) {
  return events.filter(event => event.type === 'transfer').map(event => {
    const attrs = event.attributes;
    if (!Array.isArray(attrs)) return null;
    const attrsByKey = new Map(attrs.map(a => [a.key, a.value]));
    if (attrsByKey.size !== attrs.length) return null;
    return Object.fromEntries(['sender','recipient','amount'].map(key => [key, attrsByKey.get(key)]));
  });
}
function outcome(code, matched, messagesInTx) {
  if (code !== 0) return messagesInTx === 1 ? 'failed' : 'unknown';
  return matched ? 'confirmed' : 'unknown';
}

function contractCall(address, message, raw, events, code, messagesInTx) {
  const fields = lengthFields(raw.bytes);
  for (const [number, name] of [[1, 'sender'], [2, 'contract']]) {
    const values = fields.get(number);
    if (values?.length !== 1 || typeof message[name] !== 'string' || !values[0].equals(Buffer.from(message[name]))) {
      throw Error('Decoded contract role differs from signed bytes');
    }
  }
  const roles = [];
  if (message.sender === address) roles.push('调用方');
  if (message.contract === address) roles.push('被调用合约');
  if (!roles.length) return null;
  // Nested executions can emit more execute events. Ambiguous traces cannot confirm this call.
  const executions = events.filter(event => event.type === 'execute');
  const targets = executions.flatMap(event => (event.attributes ?? [])
    .filter(attribute => attribute.key === '_contract_address').map(attribute => attribute.value));
  const confirmed = executions.length === 1 && targets.length === 1 && targets[0] === message.contract;
  return {
    row: { category: 'protocol', action: '调用智能合约', roles, outcome: outcome(code, confirmed, messagesInTx), amounts: [] },
    evidence: { sender: message.sender, contract: message.contract, executedContracts: targets },
  };
}

/** A role on one top-level message is counted once, even when sender and recipient coincide. */
export function matchMessage({address, raw, message, events, code, messagesInTx}) {
  const type = message['@type'];
  if (raw.type !== type) throw Error('Decoded type does not match signed bytes');
  const withdrawal = type === '/metaearth.wstaking.MsgWithdrawFixedDeposit';
  if (withdrawal || type === '/cosmos.staking.v1beta1.MsgDelegate') {
    const decoded = decodeStake(raw.bytes, withdrawal);
    if (!isDeepStrictEqual(message, {'@type':type, ...decoded})) throw Error('Stake differs from raw payload');
    if ((withdrawal ? decoded.account : decoded.delegator_address) !== address) return null;
    const relevant = events.filter(e => e.type === (withdrawal ? 'fixed_withdraw' : 'delegate'));
    const attributes = relevant[0]?.attributes ?? [];
    const fields = new Map(attributes.map(a => [a.key, a.value]));
    const matched = relevant.length === 1 && attributes.length === fields.size && (withdrawal
      ? fields.get('account') === address && fields.get('id') === decoded.id
      : fields.get('sender') === address && /^[1-9]\d*$/.test(decoded.amount.amount) &&
        fields.get('amount') === decoded.amount.amount + decoded.amount.denom &&
        Boolean(fields.get('validator')) && (!decoded.validator_address || fields.get('validator') === decoded.validator_address));
    return {
      row:{category:'staking',action:withdrawal ? '取回定期质押' : '委托质押',
        roles:[withdrawal ? '质押账户' : '委托质押账户'],outcome:outcome(code,matched,messagesInTx),amounts:[]},
      evidence:{message:decoded,events:relevant},
    };
  }
  if (type === '/cosmos.bank.v1beta1.MsgMultiSend') {
    return batchTransfer({address,raw,message,events,code,messagesInTx});
  }
  if (type === executeType) return contractCall(address, message, raw, events, code, messagesInTx);
  if (type === bankType) {
    const expected = decodeBankMessage(raw.bytes);
    if (expected.from_address !== message.from_address || expected.to_address !== message.to_address ||
      !isDeepStrictEqual(expected.amount, message.amount)) throw Error('Decoded bank message differs from signed bytes');
    const roles = [];
    if (expected.from_address === address) roles.push('付款方');
    if (expected.to_address === address) roles.push('收款方');
    if (!roles.length) return null;
    const validCoins = expected.amount.length > 0 && expected.amount.every(c => /^[1-9]\d*$/.test(c.amount) && c.denom) &&
      new Set(expected.amount.map(c => c.denom)).size === expected.amount.length;
    const receipt = transfer(events);
    const expectedTransfer = {sender: expected.from_address, recipient: expected.to_address,
      amount: expected.amount.map(c => c.amount + c.denom).join(',')};
    const state = outcome(code, validCoins && receipt.length === 1 && isDeepStrictEqual(receipt[0],expectedTransfer), messagesInTx);
    return {row:{category:'funds',action:'原生银行转账',roles,outcome:state,amounts:state === 'confirmed' ? expected.amount : []},
      evidence:{message:expected,transfers:receipt}};
  }
  const categoryRoles = supportedAddressRoles(type);
  const matches = categoryRoles.filter(rule => message[rule.role] === address);
  const directFields = Object.entries(message).filter(([,value]) => value === address).map(([key]) => key);
  if (!directFields.length) return null;
  const encoded = Buffer.from(address);
  const inPayload = [...lengthFields(raw.bytes).values()].some(values => values.some(value => value.equals(encoded)));
  if (!inPayload) throw Error('Decoded address does not appear in the signed top-level payload');
  const eventTypes = [...new Set(events.map(event => event.type))];
  if (matches.length) {
    const rule = matches[0];
    const [action, role, required] = actions[rule.action];
    const state = outcome(code,eventTypes.includes(required),messagesInTx);
    return {row:{category:rule.category,action,roles:[role],outcome:state,amounts:[]},
      evidence:{fields:directFields,eventTypes,required}};
  }
  return {row:{category:'unclassified',action:'待解码的顶层消息',roles:['字段中出现地址，业务角色待核'],outcome:'unknown',amounts:[]},
    evidence:{fields:directFields,eventTypes}};
}
