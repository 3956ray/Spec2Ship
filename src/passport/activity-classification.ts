import assert from 'node:assert/strict';

const categories = {
  funds: '资金收付',
  identity: '身份与授权',
  staking: '质押与治理',
  protocol: '合约与协议操作',
  unclassified: '待分类',
} as const;

type Category = keyof typeof categories;
type Outcome = 'confirmed' | 'failed' | 'unknown';
type Counts = Record<Outcome, number>;
type Rule = { category: Category; messageType: string; role: string };

// Classify the business action. Incidental transfer events from a module are not extra payments.
const rules = new Map<string, Rule>([
  ['payment_sent', { category: 'funds', messageType: '/cosmos.bank.v1beta1.MsgSend', role: 'from_address' }],
  ['payment_received', { category: 'funds', messageType: '/cosmos.bank.v1beta1.MsgSend', role: 'to_address' }],
  ['kyc_approval', { category: 'identity', messageType: '/metaearth.kyc.MsgApprove', role: 'issuer' }],
  ['sbt_creation', { category: 'identity', messageType: '/metaearth.kyc.MsgCreateSBT', role: 'issuer' }],
  ['kyc_update', { category: 'identity', messageType: '/metaearth.kyc.MsgUpdate', role: 'issuer' }],
  ['fixed_deposit', { category: 'staking', messageType: '/metaearth.wstaking.MsgDoFixedDeposit', role: 'account' }],
  ['reward_withdrawal', { category: 'staking', messageType: '/metaearth.wstaking.MsgWithdrawDelegatorReward', role: 'delegator_address' }],
  ['rollapp_state_submission', { category: 'protocol', messageType: '/metaearth.rollapp.MsgUpdateState', role: 'creator' }],
]);

export function supportedAddressRoles(messageType: string) {
  return [...rules.entries()].filter(([, rule]) => rule.messageType === messageType)
    .map(([action, rule]) => ({ action, ...rule }));
}

interface SourceRow {
  hash: string;
  index: number;
  height: number;
  type: string;
  roles: Record<string, string>;
  code: number;
  amount?: { denom: string; amount: string }[];
}

interface Evidence {
  txHash: string;
  messageIndex: number;
  result: Outcome;
}

interface Activity {
  action: string;
  distinctTx: number;
  messageResults: Counts;
  evidence: Evidence[];
}

interface AddressReport {
  address: string;
  distinctMatchedTx: number;
  activities: Activity[];
}

interface WindowCoverage {
  firstTime: string;
  lastTime: string;
  windowMessageTypes: number;
  supportedMessageTypes: number;
  windowMessages: number;
  supportedMessages: number;
  unsupportedMessages: number;
}

export function indexActivityEvidence(rows: SourceRow[]) {
  const byMessage = new Map(rows.map(row => [row.hash + '/' + row.index, row]));
  assert.equal(byMessage.size, rows.length, 'Duplicate source message');
  return byMessage;
}

function countOutcomes(results: Iterable<Outcome>): Counts {
  const counts = { confirmed: 0, failed: 0, unknown: 0 };
  for (const result of results) {
    assert.ok(Object.hasOwn(counts, result), 'Unknown verification outcome');
    counts[result]++;
  }
  return counts;
}

export function classifyAddressReport<T extends AddressReport>(
  passport: T,
  sources: ReadonlyMap<string, SourceRow>,
  coverage: WindowCoverage,
) {
  const { activities: sourceActivities, ...report } = passport;
  const activities = sourceActivities.map(activity => {
    const rule = rules.get(activity.action);
    const evidence = activity.evidence.map(record => {
      const source = sources.get(record.txHash + '/' + record.messageIndex);
      assert.ok(source, 'Missing source message for ' + record.txHash);
      const matchedRoles = Object.keys(source.roles).filter(role => source.roles[role] === passport.address);
      assert.ok(matchedRoles.length, 'Message has no attributed role for this address');
      if (rule) {
        assert.equal(source.type, rule.messageType, 'Unexpected source type for ' + activity.action);
        assert.ok(matchedRoles.includes(rule.role), 'Unexpected address role for ' + activity.action);
      }
      const contractAddress = source.roles.contract ?? source.roles.contract_address;
      return {
        ...record,
        height: source.height,
        messageType: source.type,
        role: rule?.role ?? matchedRoles.join(', '),
        transactionCode: source.code,
        ...(source.amount && { amounts: source.amount }),
        ...(contractAddress && { contractAddress }),
      };
    });
    assert.deepEqual(activity.messageResults, countOutcomes(evidence.map(item => item.result)));
    assert.equal(activity.distinctTx, new Set(evidence.map(item => item.txHash)).size);
    return { ...activity, category: rule?.category ?? 'unclassified', evidence };
  });

  const categoryOfMessage = new Map<string, string>();
  const allHashes = new Set<string>();
  const groups = Object.entries(categories).flatMap(([id, label]) => {
    const members = activities.filter(activity => activity.category === id);
    if (id === 'unclassified' && !members.length) return [];
    const hashes = new Set<string>();
    const outcomes = new Map<string, Outcome>();
    for (const member of members) {
      for (const record of member.evidence) {
        const key = record.txHash + '/' + record.messageIndex;
        const existingCategory = categoryOfMessage.get(key);
        assert.ok(!existingCategory || existingCategory === id, 'One message matched multiple primary categories');
        categoryOfMessage.set(key, id);
        hashes.add(record.txHash);
        allHashes.add(record.txHash);
        // A self-transfer can expose both address roles. Count the underlying message once.
        const previous = outcomes.get(key);
        outcomes.set(key, previous && previous !== record.result ? 'unknown' : record.result);
      }
    }
    return [{
      id, label, actionCodes: members.map(member => member.action), distinctTx: hashes.size,
      messageCount: outcomes.size, messageResults: countOutcomes(outcomes.values()),
    }];
  });
  assert.equal(allHashes.size, passport.distinctMatchedTx);
  return {
    ...report,
    activities,
    classification: {
      version: 'me-hub-activity/1',
      groups,
      coverage,
      fulfillment: null,
      security: null,
    },
  };
}
