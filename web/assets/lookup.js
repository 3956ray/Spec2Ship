'use strict';

const snapshot = window.passportSnapshot;
const profileNames = { pay: '付款地址', receive: '收款地址', issue: '身份发行地址', stake: '质押地址', rollup: 'Rollapp 提交地址' };
const actionNames = {
  payment_sent: '付款', payment_received: '收款', kyc_approval: '身份审批',
  sbt_creation: '创建 SBT', kyc_update: '身份更新', reward_withdrawal: '提取质押奖励',
  fixed_deposit: '定期存入', rollapp_state_submission: '提交 Rollapp 状态'
};
const identifiers = {
  betaDid: '2612024854677',
  betaMain: 'me1ffkm62qzrwy705k8e978k6qvs8ejazlgf49dn6',
  betaSub: 'me1cftss04khd75kfwultwslf4l6f6g0u7trwh2ds',
  demoDid: 'id-b', demoInstitution: 'RP-DEMO-01'
};
const typeNames = { auto: '主体', address: '钱包地址', 'me-id': 'ME ID', agent: 'Agent', contract: '智能合约', institution: '机构' };
const missing = {
  auto: '可选择查询对象，查看所需资料。当前只查询此资料库中的记录。',
  address: '核对网络和完整地址。新地址需要采集指定区块范围及可归属的角色证据。',
  'me-id': '需要可核验的主账户、子账户和绑定历史，并标明适用网络。',
  agent: '需要 Agent 标识、运营方对执行钱包的有效授权及可归给该 Agent 的任务记录。',
  contract: '需要执行链、合约地址、当时的代码版本，以及调用回执和对应的实际结果。',
  institution: '需要机构标识、代表权限凭据、已登记的钱包清册与委托记录。'
};

const formatNumber = value => value.toLocaleString('en-US');

const search = document.querySelector('#search');
const input = document.querySelector('#query');
const kindSelect = document.querySelector('#kind');
const result = document.querySelector('#result');

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}
function link(label, href) {
  const anchor = element('a', label);
  anchor.href = href;
  return anchor;
}
function lookupUrl(kind, q) {
  return './lookup.html?' + new URLSearchParams({kind, q});
}
function reportCard(title, metadata, q) {
  const card = element('article', undefined, 'card');
  card.append(element('p', metadata, 'meta'), element('h2', title), element('code', q, 'record-id'));
  result.replaceChildren(card);
  return card;
}
function addMetric(list, label, value) {
  const group = element('div');
  group.append(element('dt', label), element('dd', value));
  list.append(group);
}
function saveReport(passport) {
  const file = new Blob([JSON.stringify(passport, null, 2) + '\n'], {type: 'application/json'});
  const href = URL.createObjectURL(file);
  const download = link('下载', href);
  download.download = 'passport-' + passport.address + '-' + passport.throughHeight + '.json';
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
function addEvidence(card, activity) {
  const {confirmed, failed, unknown} = activity.messageResults;
  const details = element('details');
  const summary = (actionNames[activity.action] ?? activity.action) + ' · ' + activity.distinctTx + ' 笔交易，'
    + confirmed + ' 条已确认，' + failed + ' 条失败，' + unknown + ' 条待核';
  details.append(element('summary', summary));
  const list = element('ul');
  const byHash = new Map();
  for (const record of activity.evidence) {
    if (!byHash.has(record.txHash)) byHash.set(record.txHash, []);
    byHash.get(record.txHash).push(record);
  }
  for (const [hash, records] of byHash) {
    const row = element('li');
    const evidenceLink = link(hash.slice(0, 14) + '…' + hash.slice(-8), 'https://explorer.mec.me/en-US/transactions/' + hash + '?netType=hub');
    evidenceLink.title = hash + '（在新标签页查看）';
    evidenceLink.target = '_blank';
    evidenceLink.rel = 'noopener noreferrer';
    evidenceLink.className = 'mono';
    const outcomes = {confirmed: '已确认', failed: '失败', unknown: '待核'};
    const messageList = records.map(record => {
      const amounts = (record.amounts ?? []).map(coin => coin.amount + ' ' + coin.denom);
      return '#' + record.messageIndex + ' ' + (outcomes[record.result] ?? '待核') + (amounts.length ? ' · ' + amounts.join('、') : '');
    });
    const states = [...new Set(records.flatMap(record => record.rollappStatesAtSubmission ?? []).filter(Boolean))];
    const types = [...new Set(records.map(record => record.messageType))];
    const roles = [...new Set(records.map(record => record.role))];
    const contracts = [...new Set(records.map(record => record.contractAddress).filter(Boolean))];
    row.append(evidenceLink, document.createTextNode(' · 区块 ' + records[0].height),
      element('small', types.join('、') + ' · 地址角色字段 ' + roles.join('、'), 'evidence-meta'));
    if (messageList.length > 1) {
      const messages = element('details', undefined, 'batch-evidence');
      messages.append(element('summary', '逐条查看 ' + messageList.length + ' 条消息'));
      const items = element('ul');
      for (const message of messageList) items.append(element('li', message));
      messages.append(items);
      row.append(messages);
    } else row.append(element('span', '消息 ' + messageList[0], 'message-results'));
    if (states.length) row.append(element('span', '提交时 ' + states.join('、'), 'message-results'));
    if (contracts.length) row.append(element('small', '合约 ' + contracts.join('、'), 'evidence-meta'));
    list.append(row);
  }
  details.append(list);
  card.append(details);
}
const reviewProfiles = {
  pay: {
    lead: '可确认该地址的主动付款与被动收款。代客付款经历待补客户指令及授权。',
    decision: '可以确认该地址在观察期内有付款操作。申请代客付款权限时，须把转出记录逐笔对应到客户委托，收款记录单列。',
    metrics: [['payment_sent', '主动付款'], ['payment_received', '被动收款']]
  },
  receive: {
    lead: '这份样本只命中收款角色。审查代付经验时，须核对它实际发起的付款和客户授权。',
    decision: '可将已确认的收款登记为资金流入。要评估代客付款，还需提供由该地址执行的交易以及对应委托。',
    metrics: [['payment_sent', '主动付款'], ['payment_received', '被动收款']]
  },
  issue: {
    lead: '按链上消息区分身份审批、凭证创建与身份更新。同一笔交易可能含多条消息。',
    decision: '可复查该地址做过的身份操作。机构若要让它代办后续事务，还需查明当时代表谁、具体获准处理什么任务。',
    metrics: [['kyc_approval', '含身份审批'], ['sbt_creation', '含创建凭证']]
  },
  stake: {
    lead: '链上消息记录了定期存入和提取奖励。将这些操作用于受托记录前，须核对资产归属和委托指令。',
    decision: '可据此确认该地址的存入与提取行为。要认定代客户管理资产，还须补上客户身份、权限和对应任务的交付条件。',
    metrics: [['fixed_deposit', '定期存入'], ['reward_withdrawal', '提取奖励']]
  },
  rollup: {
    lead: '这里可核对提交交易与提交时状态。最终状态和客户验收需要对应的后续记录。',
    decision: '可将状态提交列入执行履历。若审批要求确认最终生效或客户验收，还需核对相应结果及任务约定。',
    metrics: [['rollapp_state_submission', '含状态提交']]
  }
};

function reportTabFromHash() {
  const fragment = location.hash.slice(1);
  if (fragment === 'rating-policy') return 'review';
  if (fragment.startsWith('category-') && document.getElementById(fragment)?.closest('#evidence')) return 'evidence';
  return ['review', 'evidence'].includes(fragment) ? fragment : 'overview';
}

function configureReportViews(card) {
  const tabs = Array.from(card.querySelectorAll('[role="tab"]'));
  function showView() {
    const selected = reportTabFromHash();
    for (const tab of tabs) {
      const panelId = tab.getAttribute('aria-controls');
      const active = panelId === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      card.querySelector('#' + panelId).hidden = !active;
    }
    if (location.hash === '#rating-policy') card.querySelector('#rating-policy').open = true;
    const target = document.getElementById(location.hash.slice(1));
    if (target?.closest('#evidence') && target.id.startsWith('category-')) target.scrollIntoView({block:'start'});
  }
  function selectTab(tab) {
    const hash = '#' + tab.getAttribute('aria-controls');
    if (location.hash !== hash) history.pushState(null, '', hash);
    showView();
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const positions = {ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1};
      if (!Object.hasOwn(positions, event.key)) return;
      event.preventDefault();
      const target = tabs[positions[event.key]];
      target.focus();
      selectTab(target);
    });
  }
  window.addEventListener('hashchange', showView);
  window.addEventListener('popstate', showView);
  showView();
}

function addCategoryIndex(container, groups) {
  const table = element('table', undefined, 'category-table');
  const header = table.createTHead().insertRow();
  for (const label of ['行为类别', '交易', '已确认消息', '失败消息', '待核消息']) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = table.createTBody();
  for (const group of groups) {
    const row = body.insertRow();
    const name = element('th');
    name.scope = 'row';
    name.append(link(group.label + ' →', '#category-' + group.id));
    row.append(name);
    for (const count of [group.distinctTx, group.messageResults.confirmed, group.messageResults.failed, group.messageResults.unknown]) {
      row.insertCell().textContent = formatNumber(count);
    }
  }
  container.append(table, element('p', '表内的 0 表示本窗口的已支持规则未命中。履约与安全需另有任务和事件证据。', 'coverage'));
}

function addCategoryEvidence(container, group, activities) {
  const section = element('section', undefined, 'category-evidence');
  section.id = 'category-' + group.id;
  const heading = element('h4', group.label);
  section.append(heading);
  if (group.messageCount) {
    heading.append(element('span', group.distinctTx + ' 笔交易 / ' + group.messageCount + ' 条消息'));
    section.append(element('p', '本类客户履约次数待评，安全事件数未评估。'));
    for (const activity of activities.filter(item => group.actionCodes.includes(item.action))) {
      addEvidence(section, activity);
    }
  } else section.append(element('p', '已支持的规则在该窗口内未命中。'));
  container.append(section);
}

function configurePrinting(card) {
  let expanded = [];
  window.addEventListener('beforeprint', () => {
    expanded = Array.from(card.querySelectorAll('details:not([open])'));
    expanded.forEach(details => { details.open = true; });
  });
  window.addEventListener('afterprint', () => {
    expanded.forEach(details => { details.open = false; });
    expanded = [];
  });
}

function showAddress(passport) {
  const role = snapshot.profiles[passport.address];
  const profile = reviewProfiles[role];
  const card = document.querySelector('#address-report').content.firstElementChild.cloneNode(true);
  const field = name => card.querySelector('[data-field="' + name + '"]');
  const windowText = formatNumber(passport.fromHeight) + '–' + formatNumber(passport.throughHeight);
  const {groups, coverage, version} = passport.classification;
  const confirmed = groups.reduce((count, group) => count + group.messageResults.confirmed, 0);
  const messages = groups.reduce((count, group) => count + group.messageCount, 0);
  field('scope').textContent = 'ME Hub 主网 / ' + profileNames[role] + ' / ' + snapshot.blocks + ' 区块';
  field('name').textContent = profileNames[role];
  field('address').textContent = passport.address;
  field('window').textContent = windowText;
  field('cutoff').textContent = coverage.lastTime.slice(0, 19).replace('T', ' ');
  field('rule-version').textContent = version;
  field('lead').textContent = profile.lead;
  field('decision').textContent = profile.decision;
  field('chain-status').textContent = formatNumber(confirmed) + ' / ' + formatNumber(messages) + ' 条消息已确认';
  field('coverage').textContent = snapshot.chain + ' · 区块 ' + windowText + '。窗口共读取 ' + formatNumber(snapshot.transactions)
    + ' 笔 Hub 交易。' + coverage.windowMessageTypes + ' 种顶层消息中有 ' + coverage.supportedMessageTypes + ' 种可按角色解析。'
    + formatNumber(coverage.unsupportedMessages) + ' 条消息超出规则覆盖，所属地址待核。';
  field('limitations').textContent = '仅涵盖本链、本窗口和已解析的地址角色。跨链活动、嵌套执行路径及客户指令需要额外来源。';
  addMetric(field('metrics'), '匹配交易', passport.distinctMatchedTx);
  for (const [action, label] of profile.metrics) {
    const activity = passport.activities.find(item => item.action === action);
    addMetric(field('metrics'), label, activity?.distinctTx ?? 0);
  }
  addCategoryIndex(field('category-index'), groups);
  for (const group of groups) addCategoryEvidence(field('evidence'), group, passport.activities);
  field('export').addEventListener('click', () => saveReport({
    ...passport,
    institutionalReview: {
      reportId: 'RP/' + passport.chain + '/' + passport.address + '/' + passport.fromHeight + '-' + passport.throughHeight + '/1',
      subjectType: 'address', issuer: 'Spec2Ship', observation: profile.lead, decision: profile.decision,
      coverageLimitations: field('limitations').textContent
    }
  }));
  field('print').addEventListener('click', () => window.print());
  configurePrinting(card);
  field('legacy').href = './index.html#' + passport.address;
  result.replaceChildren(card);
  configureReportViews(card);
}

function showBetaBinding(q) {
  const card = reportCard('ME ID 绑定记录', 'Beta Hub 测试网 · mechain_400-1', q);
  card.append(element('p', 'DID ' + identifiers.betaDid + '。绑定交易在高度 5,638,118 执行成功。按主账户、子账户与 DID 查得的地址关系一致。'),
    element('h3','主账户'), element('code', identifiers.betaMain), element('h3','子账户'), element('code', identifiers.betaSub),
    element('p','该证据确认一次历史绑定。状态查询未标明高度；完整绑定期间、主网关联及客户履约均待核。'),
    link('查看绑定交易及官方查询来源 →','./resources/identity.html'));
}
function showCase(kind, q) {
  const isId = kind === 'me-id';
  const card = reportCard(isId ? '演示身份的地址归集' : '机构 A 续额复核', '合成案例 · 教学演示', q);
  card.append(element('p', isId ? '查看同一身份下的地址在不同高度如何归集，核对绑定前后样本与未决任务。'
    : '对照两个登记钱包的模拟记录，分别查看主动还款、清算偿付与未到期本金。数值仅用于演示审查流程。'),
    link('打开合成案例 →', isId ? './resources/identity.html#demo' : './resources/institution-example.txt'));
}
function betaCaseRoles(address) {
  const payment = snapshot.betaPayment;
  return [
    [payment.owner, '委托付款方 A'],
    [payment.executor, '受托执行方 B'],
    [payment.recipient, '收款方 C']
  ].filter(([participant]) => participant === address).map(([, label]) => label);
}

function showBetaPayment(address, roles, hasMainnetReport) {
  const card = element('article', undefined, 'card');
  card.append(element('p', 'Beta Hub 测试网 · ' + snapshot.betaPayment.network, 'meta'),
    element('h2', roles.join('、') + '的付款记录'), element('code', address, 'record-id'),
    element('p', '本案中 A 出资，B 在授权范围内执行，C 收款。客户原指令待补，本笔可计入 B 履约评级的任务为 0。'));
  const actions = element('div', undefined, 'decision-actions');
  actions.append(link('查看授权、到账与缺件 →', './delegation-case.html'));
  if (address === snapshot.betaPayment.executor) {
    const download = link('下载执行地址 Passport（JSON）', './resources/beta-executor-passport.json');
    download.download = 'beta-executor-passport.json';
    actions.append(download);
  }
  card.append(actions);
  if (hasMainnetReport) result.append(card);
  else result.replaceChildren(card);
}

function renderQuery(kind, identifier) {
  const normalized = identifier.toLowerCase();
  const passport = snapshot.passports.find(p => p.address.toLowerCase() === normalized);
  const roles = betaCaseRoles(normalized);
  const addressLookup = kind === 'address' || kind === 'auto';
  if (addressLookup && (passport || roles.length)) {
    if (passport) showAddress(passport);
    if (roles.length) showBetaPayment(normalized, roles, Boolean(passport));
    return;
  }
  const matchesDid = normalized === identifiers.betaDid;
  const matchesBindingAddress = normalized === identifiers.betaMain || normalized === identifiers.betaSub;
  if (((kind === 'me-id' || kind === 'auto') && matchesDid)
    || ((kind === 'address' || kind === 'auto') && matchesBindingAddress)) return showBetaBinding(identifier);
  if ((kind === 'me-id' || kind === 'auto') && normalized === identifiers.demoDid) return showCase('me-id', identifier);
  if ((kind === 'institution' || kind === 'auto') && normalized === identifiers.demoInstitution.toLowerCase()) return showCase('institution', identifier);
  const card = reportCard('未找到已核实的' + typeNames[kind] + '报告', '本地资料库 · 待补证', identifier);
  card.append(element('p', missing[kind]), element('p', '该主体的履约与评级保持待评。'));
  if (passport) card.append(link('单独查看该地址的主网记录 →', lookupUrl('address', passport.address)));
  if (roles.length) card.append(link('单独查看该地址的测试网付款记录 →', lookupUrl('address', normalized)));
}
function addSample(kind, id, label, source) {
  const sample = link('', lookupUrl(kind, id));
  sample.className = 'sample';
  sample.append(element('span', label), element('small', source), element('span', '↗', 'sample-arrow'));
  if (kind === selectedKind && id.toLowerCase() === selectedIdentifier.toLowerCase()) sample.setAttribute('aria-current', 'page');
  document.querySelector('#samples').append(sample);
}
const params = new URLSearchParams(location.search);
const kind = Object.hasOwn(typeNames, params.get('kind')) ? params.get('kind') : 'auto';
const q = (params.get('q') ?? '').trim();
const defaultPassport = snapshot.passports.find(item => snapshot.profiles[item.address] === 'pay');
const selectedKind = q ? kind : 'address';
const selectedIdentifier = q || defaultPassport.address;

for (const role of ['pay','receive','issue','stake','rollup']) {
  const address = Object.keys(snapshot.profiles).find(id => snapshot.profiles[id] === role);
  addSample('address', address, profileNames[role], '主网 · ' + snapshot.blocks + ' 区块');
}
addSample('me-id', identifiers.betaDid, 'ME ID ' + identifiers.betaDid, '测试网 · 绑定');
addSample('address', snapshot.betaPayment.executor, '受托执行地址 B', '测试网 · 委托付款');
addSample('me-id', identifiers.demoDid, 'ME ID 归属案例', '合成演示');
addSample('institution', identifiers.demoInstitution, '机构 A 续额案例', '合成演示');

search.addEventListener('submit', event => {
  event.preventDefault();
  const q = input.value.trim();
  if (!q) {
    input.setCustomValidity('请输入完整标识。');
    input.reportValidity();
    return;
  }
  location.href = lookupUrl(kindSelect.value, q);
});
input.addEventListener('input', () => input.setCustomValidity(''));
kindSelect.value = kind;
if (q) {
  input.value = q;
  renderQuery(kind, q);
} else {
  showAddress(defaultPassport);
}
