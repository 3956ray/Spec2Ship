import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classifyAddressReport, indexActivityEvidence } from '../src/passport/activity-classification.ts';
import { decodeCandyRefund } from '../src/passport/refund.ts';
import { assessFulfillment, checkAuthorization } from '../src/passport/review.ts';

const releaseDir = fileURLToPath(new URL('../web/resources/release/', import.meta.url));
const read = name => JSON.parse(readFileSync(resolve(releaseDir, 'evidence', name + '.json'), 'utf8'));
const display = value => BigInt(value).toLocaleString('en-US');
const explorer = hash => 'https://explorer.mec.me/en-US/transactions/' + hash + '?netType=hub';

function local(id, label) {
  const url = 'evidence/' + id + '.json';
  const sha256 = createHash('sha256').update(readFileSync(resolve(releaseDir, url))).digest('hex');
  return { id, label, url, sha256 };
}

function claim(label, outcome, status, category, detail, ...evidence) {
  return { label, outcome, status, category, detail, evidence };
}

function refundReport() {
  const raw = read('refund');
  const action = decodeCandyRefund(raw);
  return {
    id: 'mainnet-refund', title: '合约退款核验', kind: 'mainnet',
    subject: action.payer, identifiers: [action.payer, raw.tx.txHash],
    chainId: raw.chainId, throughHeight: raw.tx.height, cutoffTime: raw.observedBlock.time,
    scope: '一笔主网交易中的一条合约执行消息，消息序号 ' + raw.tx.messageIndex + '。',
    summary: '合约已退回 ' + display(action.amount) + ' ' + action.asset + '。客户委托与履约仍待核实。',
    actions: [action],
    claims: [
      claim('退款到账', display(action.amount) + ' ' + action.asset, 'verified', 'funds',
        '退款事件与实际转账的币种、数量、收款人相符；一个资金动作。', 'refund', 'transaction'),
      claim('谁执行、谁付款、谁收款', '三方角色已区分', 'verified', 'funds',
        '调用者 ' + action.operator + '；付款合约 ' + action.payer + '；收款地址 ' + action.recipient + '。', 'refund'),
      claim('客户任务履约', '待评', 'missing', 'funds', '缺少可归属的已接受指令、有效授权及约定的验收条件。', 'refund'),
    ],
    sources: [local('refund', '交易回执、合约版本与区块位置'), { id: 'transaction', label: '主网交易浏览器', external: true, url: explorer(raw.tx.txHash) }],
    limitations: ['单节点归档。多条事件来自同一笔交易。', '本样本不涵盖该合约全部历史，也未确认操作方是 Agent。'],
  };
}

function checkHeight(record, height) {
  assert.equal(record.requestedHeight, height, 'Query requested another block');
  assert.equal(record.servedHeight, String(height), 'Node did not serve the requested block');
}

function bankAt(subject, height) {
  const pages = subject.endpoints.bank;
  assert.ok(pages.length > 0);
  const balances = new Map();
  for (const [index, page] of pages.entries()) {
    checkHeight(page, height);
    assert.equal(page.http, 200);
    assert.equal(Boolean(page.response.pagination.next_key), index < pages.length - 1, 'Incomplete bank pagination');
    for (const { denom, amount } of page.response.balances) {
      assert.ok(!balances.has(denom), 'Duplicate balance denomination');
      assert.match(amount, /^\d+$/);
      balances.set(denom, BigInt(amount));
    }
  }
  return balances.get('umec') ?? 0n;
}

function positionReports() {
  const { anchor, binding, subjects } = read('positions');
  const history = read('binding');
  const { height, chainId } = anchor;
  assert.equal(anchor.http, 200);
  assert.equal(binding.http, 200);
  checkHeight(binding, height);
  const mapped = binding.returnedBinding;
  assert.equal(mapped.status, 'DID_STATUS_ACTIVE');
  assert.equal(mapped.address, subjects['bound-main'].address);
  assert.equal(mapped.sub_account, subjects['bound-sub'].address);
  assert.notEqual(mapped.address, mapped.sub_account);
  assert.equal(history.binding.txCode, 0);
  assert.equal(history.chainId, chainId);
  const before = history.historical.beforeBinding, after = history.historical.bindingBlock;
  for (const [record, expected, block] of [[before, '', history.binding.height - 1], [after, mapped.sub_account, history.binding.height]]) {
    assert.equal(record.httpStatus, 200);
    assert.equal(record.requestedHeight, block);
    assert.equal(record.returnedHeight, String(block));
    assert.equal(record.mapping.did, mapped.did);
    assert.equal(record.mapping.address, mapped.address);
    assert.equal(record.mapping.sub_account, expected);
  }
  const common = { kind: 'mainnet', chainId, throughHeight: height, cutoffTime: anchor.time };
  const sources = [local('positions', '同一高度的登记、原生余额与质押回包'), local('binding', '绑定前后及三向查询')];
  const subjectReports = ['bound-main', 'bound-sub'].map((role, index) => {
    const entry = subjects[role];
    const name = index === 0 ? '主地址' : '子地址';
    const bank = bankAt(entry, height);
    const flex = entry.endpoints.flexible;
    checkHeight(flex, height);
    const claims = [
      claim('原生银行余额', display(bank) + ' umec', 'verified', 'funds', '指定区块的银行余额分页已读至末页。', 'positions'),
      claim('ME ID 登记', '登记的' + name, 'verified', 'identity', '在报告截止区块登记于 ME ID ' + mapped.did + '。', 'binding', 'positions'),
    ];
    if (flex.http === 200) {
      const delegation = flex.response.delegation_response;
      assert.equal(delegation.balance.denom, 'umec');
      assert.equal(delegation.delegation.delegator_address, entry.address);
      claims.push(claim('原生活期质押', display(delegation.balance.amount) + ' umec', 'verified', 'staking',
        '模块内 unmovable 为 ' + display(delegation.delegation.unmovable) + ' umec；与银行余额分别列示。', 'positions'));
    } else {
      claims.push(claim('原生活期质押', '金额待核', 'missing', 'staking',
        '该委托查询返回 HTTP ' + flex.http + '。此项未计入已核实余额。', 'positions'));
    }
    return { ...common, id: 'mainnet-' + role, title: '登记' + name + '资产核验', subject: entry.address, identifiers: [entry.address],
      scope: '该地址在截止高度的原生银行与质押模块。', summary: '原生银行余额 ' + display(bank) + ' umec。其他资产按来源分别核验。',
      claims, sources, limitations: ['单节点账户快照；链下资产、跨链资产和借贷仓位待核。'] };
  });
  const total = bankAt(subjects['bound-main'], height) + bankAt(subjects['bound-sub'], height);
  const group = { ...common, id: 'mainnet-meid', title: 'ME ID 登记地址及余额', subject: mapped.did, identifiers: [mapped.did],
    relatedReports: subjectReports.map(({ id, title, subject }) => ({ id, title, subject })),
    scope: '截止区块登记的一个主地址和一个子地址。', summary: '两个登记地址的原生银行余额合计 ' + display(total) + ' umec。',
    claims: [
      claim('登记关系', '一主一子', 'verified', 'identity', '绑定前一块子地址字段为空；在区块 ' + display(history.binding.height) + ' 已出现该子地址，报告截止高度再次核实。', 'binding', 'positions'),
      claim('原生银行余额', display(total) + ' umec', 'verified', 'funds', '两个登记地址按同一高度读取到末页，活期质押单列于地址报告。', 'positions'),
      claim('完整资产和主体身份', '待核', 'missing', 'scope', '借贷仓位、其他地址及机构 KYB 均缺少独立清册或凭证。', 'positions'),
    ], sources, limitations: ['本例不含法人或受托 Agent 的归属证明。', '原生银行余额与全资产净值采用不同口径。子地址活期查询未取得金额。'] };
  return [group, ...subjectReports];
}

function formatReport(report) {
  return { ...report, schemaVersion: 1, network: report.chainId, ruleVersion: 'passport-review/1.0',
    subject: { kind: report.id === 'mainnet-meid' ? 'me-id' : 'address', value: report.subject } };
}

export function refundSnapshot() {
  return formatReport(refundReport());
}

const profiles = { pay: '付款观察地址', receive: '收款观察地址', issue: '凭证签发地址', stake: '质押观察地址', rollup: 'Rollapp 提交地址' };
const actionLabels = {
  payment_sent: '转出', payment_received: '转入', kyc_approval: '身份审批签发', kyc_update: '身份记录更新',
  sbt_creation: '身份凭证签发', fixed_deposit: '定期质押存入', reward_withdrawal: '提取质押奖励', rollapp_state_submission: '提交 Rollapp 状态',
};

function windowReports() {
  const scope = read('coverage');
  const types = new Set(scope.supportedMessageTypes);
  const histogram = Object.entries(scope.messageTypeHistogram);
  const supported = histogram.filter(([type]) => types.has(type)).reduce((total, [, count]) => total + count, 0);
  const coverage = { firstTime: scope.firstTime, lastTime: scope.lastTime, windowMessageTypes: histogram.length,
    supportedMessageTypes: types.size, windowMessages: scope.chainMessages, supportedMessages: supported, unsupportedMessages: scope.unsupportedMessages };
  assert.equal(supported + coverage.unsupportedMessages, coverage.windowMessages);

  return Object.entries(profiles).map(([role, title]) => {
    const source = 'window-' + role;
    const { rows, ...record } = read(source);
    assert.equal(record.chain, scope.chain);
    assert.equal(record.fromHeight, scope.first);
    assert.equal(record.throughHeight, scope.last);
    const data = classifyAddressReport(record, indexActivityEvidence(rows), coverage);
    const claims = data.activities.map(activity => {
      const { confirmed, failed, unknown } = activity.messageResults;
      return claim(actionLabels[activity.action], confirmed + ' 条已核实', 'verified', activity.category,
        '按角色匹配 ' + activity.distinctTx + ' 笔去重交易。消息执行失败 ' + failed + ' 条，结果待核 ' + unknown + ' 条。', source);
    });
    const sources = [local(source, '对应地址的逐条消息、角色和回执摘录'), local('coverage', '观察窗及全窗消息类型分母')];
    if (role === 'stake') {
      const staking = read('positions').subjects.staking;
      assert.equal(staking.address, record.address);
      checkHeight(staking.endpoints.fixedOpen, scope.last);
      assert.equal(staking.endpoints.fixedOpen.http, 200);
      const deposits = staking.endpoints.fixedOpen.response.FixedDeposit;
      assert.equal(new Set(deposits.map(item => item.id)).size, deposits.length);
      const amount = deposits.reduce((sum, position) => {
        assert.equal(position.account, record.address);
        assert.equal(position.principal.denom, 'umec');
        return sum + BigInt(position.principal.amount);
      }, 0n);
      sources.push(local('positions', '截止区块的原生质押仓位'));
      claims.push(claim('未到期定期质押本金', display(amount) + ' umec', 'verified', 'staking',
        deposits.length + ' 笔期末仓位。与窗口内新增动作数量分别计算。', 'positions'));
    }
    if (role === 'rollup') claims.push(claim('Rollapp 最终状态', '待确认', 'missing', 'protocol',
      '采集时只观察到 Hub 受理和提交时状态，缺少随后达成最终状态的记录。', source));
    claims.push(claim('客户任务及执行身份', '待评', 'missing', 'scope', '缺少委托方原指令、授权及任务清册。', source));
    return { id: 'mainnet-' + role, title, kind: 'mainnet', subject: record.address, identifiers: [record.address],
      chainId: scope.chain, throughHeight: scope.last, cutoffTime: scope.lastTime,
      scope: 'ME Hub 区块 ' + display(scope.first) + ' 至 ' + display(scope.last) + '，共 ' + scope.blocks + ' 个区块。',
      summary: '按已支持角色命中 ' + record.distinctMatchedTx + ' 笔不同交易。',
      claims, sources, coverage, limitations: ['一个节点的固定观察窗。', '角色规则覆盖全窗 ' + display(supported) + ' / ' + display(scope.chainMessages) + ' 条顶层消息。客户完整任务数待核。'] };
  });
}

function fixtureReports() {
  const fixture = read('mandate');
  const scale = 10n ** BigInt(fixture.decimals);
  const show = amount => {
    assert.equal(amount % scale, 0n, 'This fixture displays whole USDC');
    return display(amount / scale) + ' USDC';
  };
  return fixture.scenarios.map(scenario => {
    const amount = BigInt(scenario.received);
    const terms = { asset: fixture.asset, recipient: fixture.recipient, amount };
    const instruction = scenario.instruction === null ? null : BigInt(scenario.instruction);
    const task = instruction === null ? undefined : {
      id: 'fixture-A/task', source: 'fixture:accepted', owner: fixture.owner, executor: fixture.executor,
      acceptedHeight: fixture.acceptedHeight, deadlineHeight: fixture.deadlineHeight, terms: { ...terms, amount: instruction },
      ...(scenario.failureFindingHeight ? { failureFinding: { source: 'fixture:review', height: scenario.failureFindingHeight } } : {}),
    };
    const execution = { id: 'fixture:payment', source: 'fixture:receipt', height: fixture.height, owner: fixture.owner,
      executor: fixture.executor, submitted: terms, received: terms, receipt: 'settled', task,
      grant: { owner: fixture.owner, delegate: fixture.executor, recipient: fixture.recipient, asset: fixture.asset, remainingAllowance: BigInt(fixture.allowance), source: 'fixture:grant' } };
    const auth = checkAuthorization(execution);
    const fulfillment = assessFulfillment(execution, fixture.asOf, 1);
    const claims = [
      claim('C 实际到账', show(amount), 'verified', 'funds', '合成回执中 A 为资金方，B 为执行人，C 为实际收款人。', 'mandate'),
      claim('授权范围', auth === 'within_observed_grant' ? '授权范围内' : '超出授权上限', 'verified', 'identity',
        '有效授权允许 B 付给 C，额度 ' + show(execution.grant.remainingAllowance) + '；本次执行 ' + show(amount) + '。', 'mandate'),
    ];
    if (instruction !== null && instruction !== amount) {
      claims.push(claim('指令金额', '多付 ' + show(amount - instruction), 'verified', 'funds',
        'B 已接受的任务金额为 ' + show(instruction) + '。最终责任仍需结案证据。', 'mandate'));
    }
    const conflict = fulfillment.reason === 'conflicting_evidence';
    const completed = fulfillment.status === 'completed';
    const reason = conflict ? '模拟到账与模拟归责失败记录相互矛盾。' : completed ? 'B 已接受的指令与期限内实际到账匹配，以到账作为此任务验收条件。'
      : instruction === null ? '缺少 B 已接受的原始指令。' : '需要已归责的结案结果。';
    claims.push(claim('按客户指令履约', completed ? '已完成' : conflict ? '暂停判定' : '待评',
      completed ? 'verified' : conflict ? 'conflict' : 'missing', 'funds', reason, 'mandate'));
    return { id: 'demo-' + scenario.id, title: '模拟付款 · ' + scenario.label, kind: 'synthetic', subject: fixture.executor,
      identifiers: ['demo-' + scenario.id, fixture.executor], chainId: fixture.chain, throughHeight: fixture.asOf,
      scope: '假设单任务、单次执行、单笔结算。', summary: scenario.label + '。' + reason,
      claims, sources: [local('mandate', '本地模拟输入、回执与指令')], limitations: ['合成资料仅演示规则；没有对应链上交易或真实客户。'] };
  });
}

export function buildRelease() {
  const reports = [refundSnapshot(), ...positionReports().map(formatReport),
    ...windowReports().map(formatReport), ...fixtureReports().map(formatReport)];
  const ids = new Set();
  for (const report of reports) {
    assert.ok(!ids.has(report.id), 'Duplicate report: ' + report.id);
    ids.add(report.id);
    for (const item of report.claims) assert.ok(item.evidence.length && item.evidence.every(id => report.sources.some(source => source.id === id)));
  }
  const catalog = { schemaVersion: 1, defaultReport: 'mainnet-refund',
    reports: reports.map(({ id, title, kind, subject, identifiers, chainId, throughHeight }) =>
      ({ id, title, kind, subject, identifiers, chainId, throughHeight, file: 'reports/' + id + '.json' })) };
  return { reports, catalog };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { reports, catalog } = buildRelease();
  const files = [...reports.map(report => ['reports/' + report.id + '.json', report]), ['catalog.json', catalog]];
  for (const [relativePath, data] of files) {
    const file = resolve(releaseDir, relativePath);
    const contents = JSON.stringify(data, null, 2) + '\n';
    if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), contents, relativePath + ' diverges from evidence');
    else {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, contents);
    }
  }
  console.log('Replayed ' + reports.length + ' reports from frozen evidence.');
}
