import { readFileSync } from 'node:fs';

const directoryStyles = readFileSync(new URL('../../web/assets/lookup.css', import.meta.url), 'utf8');

const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function html(value) {
  return String(value).replace(/[&<>"']/g, character => replacements[character]);
}

function number(value) {
  return integer.format(BigInt(value));
}

function field(label, value, monospace = false) {
  return `<div><dt>${html(label)}</dt><dd${monospace ? ' class="mono"' : ''}>${html(value)}</dd></div>`;
}

function evidenceRow(row, model) {
  const outgoing = row.direction === 'out';
  const direction = outgoing ? '转出' : '转入';
  const explorer = 'https://explorer.mec.me/en-US/transactions/' + encodeURIComponent(row.hash) + '?netType=hub';
  const archive = Object.fromEntries(
    ['hash', 'height', 'index', 'type', 'roles', 'code', 'events', 'transfers', 'paid']
      .map(key => [key, row[key]]),
  );
  archive.amount = [{ denom: row.denom, amount: row.amount }];
  return `<details class="record" data-category="${html(row.category)}" data-direction="${html(row.direction)}" data-party="${html(row.counterparty)}" data-search="${html([row.ref, row.hash, row.height, row.counterparty, row.amount].join(' ').toLowerCase())}">
    <summary>
      <span class="record-id mono">${html(row.ref)}</span>
      <span class="record-height mono">${number(row.height)}</span>
      <span class="record-direction ${outgoing ? 'out' : 'in'}"><i aria-hidden="true">${outgoing ? '↗' : '↙'}</i>${direction}</span>
      <span class="record-amount">${number(row.amount)} <small>${html(row.denom)}</small></span>
      <span class="record-counter mono" title="${html(row.counterparty)}">${html(row.counterparty.slice(0, 8))}…${html(row.counterparty.slice(-6))}</span>
      <span class="indicator" aria-hidden="true"></span>
    </summary>
    <div class="record-body"><dl class="fields">
      ${field('交易哈希', row.hash, true)}
      ${field('消息序号（从 0 起）', row.index)}
      ${field('本地址在此笔的角色', outgoing ? '付款方' : '收款方')}
      ${field('实际付款地址', row.transfers[0].sender, true)}
      ${field('实际收款地址', row.transfers[0].recipient, true)}
      ${field('到账依据', '回执成功，transfer 事件的双方地址、币种及金额与消息一致。')}
      ${field('链上回执码', row.code)}
      ${field('消息类型', row.type, true)}
    </dl><details class="raw"><summary>查看交易标签与复核编号</summary>
      <p>字典基础标签「${html(model.bankLabel.title)}」 · 护照分类「${html(row.category)}」。${html(model.bankLabel.note)}</p>
      <p>复核编号 <code>${html(model.report.chainId)}/${html(row.hash)}/${row.index}</code></p>
      <p>如需更正，请将复核编号、疑问字段与可复查的证据一并交给报告签发方。</p>
      <a href="${html(model.bankLabel.source)}" target="_blank" rel="noopener noreferrer">查看本版字典来源</a></details>
    <details class="raw"><summary>查看原始记录字段</summary><pre>${html(JSON.stringify(archive, null, 2))}</pre></details>
    <a class="text-link" href="${html(explorer)}" target="_blank" rel="noopener noreferrer">在 ME 浏览器复核（需联网）<span aria-hidden="true"> ↗</span></a></div>
  </details>`;
}

const styles = `
:root {
  color-scheme: light; --bg:#faf9f6; --paper:var(--bg); --bg-subtle:#f3f2ed; --surface:#fff;
  --ink:#0f1412; --ink-2:#3d4542; --ink-3:#65706b; --muted:var(--ink-3);
  --emerald:#0a6e4c; --green:var(--emerald); --emerald-soft:#e6eee8;
  --hairline:#e6e5de; --hairline-strong:#d9d9d1; --line:var(--hairline); --light:#f0f3ee;
  --font-serif:"Songti SC","Noto Serif CJK SC",Georgia,serif;
  --font-mono:"SF Mono",Menlo,Consolas,monospace; --mono:var(--font-mono);
}
*,*::before,*::after {box-sizing:border-box}
body {margin:0;background:var(--paper);color:var(--ink);font:15px/1.65 "PingFang SC","Microsoft YaHei",system-ui,sans-serif;overflow-wrap:anywhere}
h1,h2,h3,p,dl {margin:0}
h2 {font-size:21px;letter-spacing:-.025em}
a {color:inherit;text-underline-offset:4px}
button,input,select {font:inherit;color:inherit}
.mono {font-family:var(--mono);overflow-wrap:anywhere}
.skip {position:absolute;left:12px;top:-80px}.skip:focus {top:8px;z-index:5;background:white}
.mast {border-bottom:1px solid var(--line)}
.mast-inner {width:min(1064px,calc(100% - 56px));margin:auto;min-height:54px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand {white-space:nowrap;flex-shrink:0;display:flex;align-items:center;gap:9px;font-weight:620;font-size:14px}
.brand-mark {border-radius:6px;background:var(--ink);color:white;padding:2px 4px;font:600 11px/17px var(--mono)}
.brand small,.edition,.note {color:var(--muted);font-size:13px;font-weight:400}
.query-bar label {font-weight:600}.query-bar form {align-items:center}
.query-bar button {white-space:nowrap}
.report-downloads a {text-decoration:none}
.report-panel .category-table a {text-decoration:none}
.report-panel .category-table a:hover {text-decoration:underline}
.category-table td {vertical-align:top}.category-table td:last-child {text-align:left}
.category-table td:nth-child(2) {font-variant-numeric:tabular-nums}
.report-panel .scope dd {margin:0}
.head {display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:16px}
.controls select {border:1px solid var(--hairline-strong);border-radius:6px;padding:4px 10px;background:white;margin-bottom:10px}
.signature-line {display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.filter-line {display:flex;align-items:center;justify-content:space-between;gap:12px}
.report-panel .assessment dd {color:var(--ink)}
.report-panel .assessment div:first-child dd {color:var(--emerald)}
.report-panel .report-lead {max-width:40em}
 .section-switch a {padding:6px 15px;text-decoration:none;border-radius:20px;color:var(--ink-2);font-size:13px}
.section-switch a[aria-current="page"] {background:white;color:var(--ink);box-shadow:0 1px 3px #10141020}
.report-toolbar {position:sticky;top:0;z-index:3;background:var(--paper);padding-top:8px}
.category-table th:first-child {width:20%}.category-table th:nth-child(2) {width:10%}.category-table th:nth-child(3) {width:15%}
.overview-layout .inline-action {margin-top:14px}
.overview-layout h2 {margin-bottom:9px}
.report-panel .category-table td:last-child,.report-panel .category-table th:last-child {text-align:left;padding-left:5%}
.controls {margin-bottom:15px}
.filter-line {flex-wrap:wrap}
.group {display:flex;border:1px solid #a8b7ad;border-radius:4px;overflow:visible}
.group button {border:0;border-radius:0;background:transparent;padding:6px 12px;cursor:pointer;font-size:14px}
.group button+button {border-left:1px solid #a8b7ad}
.group button[aria-pressed="true"] {background:var(--green);color:#fff}
.search {position:relative}
.search input {width:245px;max-width:100%;border:1px solid #9baea1;background:transparent;border-radius:3px;padding:7px 11px;font-size:14px}
.result-count {font-size:13px;color:var(--muted);margin-top:8px}
.record-head,.record>summary {display:grid;grid-template-columns:44px minmax(100px,.9fr) minmax(63px,.65fr) minmax(116px,1.1fr) minmax(102px,1fr) 16px;gap:10px;align-items:center}
.record-head {color:var(--muted);padding:6px 9px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);font-size:12px}
details>summary {cursor:pointer}
.record>summary {padding:12px 9px;font-size:14px;list-style:none}
.record>summary::-webkit-details-marker {display:none}
.record>summary:hover,.record[open]>summary {background:var(--light)}
.record {border-bottom:1px solid var(--line)}
.record-id,.record-counter {font-size:12px;color:var(--muted)}
.record-direction {white-space:nowrap;font-weight:600}
.record-direction.in {color:var(--green)}
.record-direction i {font-style:normal;margin-right:4px}
.record-amount {font-variant-numeric:tabular-nums;font-weight:600}
.record-amount small {font-size:12px;font-weight:400}
.indicator {justify-self:center;height:7px;width:7px;transform:rotate(45deg);border:solid var(--muted);border-width:0 1.5px 1.5px 0}
.record[open]>summary .indicator {transform:rotate(225deg)}
.record-body {padding:15px 20px;background:#f5f7f2}
.fields>div,.scope>div {display:grid;grid-template-columns:135px minmax(0,1fr);gap:12px;margin:4px 0}
.fields dt,.scope dt {color:var(--muted);font-size:14px}
.fields dd,.scope dd {margin:0;font-size:14px}
.fields dd.mono {font-size:12px}
.raw {margin:14px 0;font-size:13px;color:var(--muted)}
.raw pre {white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.55 var(--mono);color:var(--ink);max-height:28rem;overflow:auto}
.text-link {font-size:14px;color:var(--green);font-weight:600}
.scope>div {padding:9px 0;margin:0;border-bottom:1px solid var(--line)}
.sources {margin:17px 0 0;padding:0;list-style:none}
.sources li {background:var(--light);margin-top:6px;padding:10px 14px}
.sources small {display:block;font-size:13px;color:var(--muted)}
.sources .mono {font-size:12px}
.file-check {margin-top:18px;padding:12px 16px;border:1px solid var(--line);border-radius:3px}
.file-check summary {font-weight:600;color:var(--green)}
.file-check p,.file-check label {display:block;margin-top:10px;font-size:14px}
.file-check code {font:12px/1.6 var(--mono);overflow-wrap:anywhere}
.file-check input {display:block;max-width:100%;margin-top:5px;font-size:14px}
.file-check input::file-selector-button {margin-right:9px;padding:5px 12px;border:1px solid #a8b7ad;background:var(--light);color:var(--ink);border-radius:3px;cursor:pointer}
.file-check [role="status"] {font-weight:600}
footer {margin:36px 0 32px;padding-top:12px;border-top:1px solid var(--line)}
footer span {color:var(--muted);font-size:13px}
[hidden] {display:none!important}
@media (max-width:640px) {
  .head,.filter-line {align-items:flex-start;flex-direction:column}
  .mast-inner {width:calc(100% - 36px)}
  .edition {text-align:right;font-size:10px}
  .brand {gap:6px}
  .report-panel {scroll-margin-top:112px}
  .category-table thead {display:none}
  .category-table tr {display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:3px 14px;padding:10px 0;border-bottom:1px solid var(--line)}
  .report-panel .category-table tr > * {width:auto;border:0;padding:0;text-align:left}
  .category-table td:nth-child(2)::after {content:" 条"}
  .report-panel .category-table td:last-child {grid-column:1/-1;padding:0;color:var(--muted);font-size:12px}
  .search,.search input {width:100%}
  .record-head,.record>summary {grid-template-columns:32px minmax(70px,1fr) 45px minmax(91px,1fr) 10px;gap:4px}
  .record>summary {padding:12px 3px;font-size:12px}
  .record-head {padding-inline:3px}
  .record-counter,.counter-head {display:none}
  .record-id,.record-amount small {font-size:11px}
  .record-body {padding:12px}
  .fields>div,.scope>div {grid-template-columns:minmax(80px,28%) minmax(0,1fr);gap:7px}
  .fields dt,.scope dt {font-size:13px}
  .signature-line {flex-wrap:wrap}
}
@media print {
  .mast,.rail,.controls,.pdf,.text-link,.skip {display:none!important}
  .wrap {width:100%}
  .layout {display:block}
  .cover {padding-top:0}
  .record-body,.raw {display:none}
  .block {break-inside:auto}
  .record,.category {break-inside:avoid}
}
`;

const behaviour = `
(() => {
  const controls = document.querySelector('.controls');
  const buttons = [...controls.querySelectorAll('[data-filter]')];
  const records = [...document.querySelectorAll('details.record')];
  const search = controls.querySelector('input');
  const category = document.querySelector('#category-filter');
  const counter = controls.querySelector('[role="status"]');
  let direction = 'all';
  function applyFilters() {
    const query = search.value.trim().replaceAll(',', '').toLowerCase();
    const categoryRows = records.filter(row => !category.value || row.dataset.category === category.value);
    const counts = {all:categoryRows.length, out:0, in:0};
    for (const row of categoryRows) counts[row.dataset.direction]++;
    for (const button of buttons) {
      const key = button.dataset.filter;
      button.textContent = {all:'全部', out:'转出', in:'转入'}[key] + ' ' + counts[key];
    }
    const counterparties = new Set(categoryRows.map(row => row.dataset.party)).size;
    document.querySelector('#ledger .note').textContent = '所选类别涉及 ' + counterparties + ' 个不同对手地址';
    let shown = 0;
    for (const record of records) {
      const matches = (direction === 'all' || record.dataset.direction === direction)
        && (!category.value || record.dataset.category === category.value) && record.dataset.search.includes(query);
      record.hidden = !matches;
      if (matches) shown++;
    }
    document.querySelector('.record-head').hidden = !shown;
    counter.textContent = !categoryRows.length ? '观察窗内未识别此类记录。选择「全部类别」可查看其他交易。' : shown ? '显示 ' + shown + ' 条，所选类别共 ' + categoryRows.length + ' 条。点开记录可核对回执。' : '没有匹配记录。可切换收付方向或清空查询。';
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      direction = button.dataset.filter;
      for (const choice of buttons) choice.setAttribute('aria-pressed', String(button === choice));
      applyFilters();
    });
  }
  category.addEventListener('change',applyFilters);
  for (const link of document.querySelectorAll('[data-show-category]')) {
    link.addEventListener('click', () => { category.value=link.dataset.showCategory; search.value=''; buttons[0].click(); });
  }
  search.addEventListener('input', applyFilters);
  const panels = [...document.querySelectorAll('.report-panel')];
  const tabs = [...document.querySelectorAll('.section-switch a')];
  function showPanel() {
    const target = document.getElementById(location.hash.slice(1));
    const active = target?.closest('.report-panel') || panels[0];
    for (const panel of panels) panel.hidden = panel !== active;
    for (const tab of tabs) {
      if (tab.hash === '#' + active.id) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    if (target && target.getBoundingClientRect().top < 0) target.scrollIntoView();
  }
  window.addEventListener('hashchange', showPanel);
  const lookup = document.querySelector('#search');
  const queryInput = document.querySelector('#quick-query');
  const queryStatus = document.querySelector('#query-status');
  queryInput.addEventListener('input', () => { queryStatus.textContent = ''; });
  lookup.addEventListener('submit', event => {
    event.preventDefault();
    const query = queryInput.value.trim().toLowerCase();
    if (!query) return;
    const identity = query.replace(/^me\\s*id\\s*[:：#]?\\s*/i, '');
    const isSubject = query === lookup.dataset.address || query === lookup.dataset.reportId || identity === lookup.dataset.meId;
    queryStatus.textContent = '';
    if (isSubject) {
      location.hash = 'overview';
      showPanel();
      queryStatus.textContent = '已匹配本报告的观察地址。';
      return;
    }
    if (!records.some(row => row.dataset.search.includes(query.replaceAll(',', '')))) {
      queryStatus.textContent = '本报告未收录此标识。可输入观察地址、登记 ME ID 或逐笔证据编号。';
    }
    category.value = '';
    search.value = query;
    buttons[0].click();
    location.hash = 'ledger';
    showPanel();
    search.focus();
  });
  showPanel();
  controls.hidden = false;
  applyFilters();
})();
`;

export function renderInteractive(model) {
  const { report, window: addressWindow, coverage, stats, decision } = model;
  const rows = model.rows.map(row => evidenceRow(row, model)).join('');
  const categories = model.sections.map(section => {
    return `<tr><th scope="row"><a href="#ledger" data-show-category="${html(section.name)}">${html(section.name)} →</a></th><td>${number(section.refs.length)}</td><td>${html(section.status)}</td><td>${html(section.description)}</td></tr>`;

  }).join('');
  const sources = model.evidence.map(source => `<li><small>${html(source.label)} · SHA-256</small><span class="mono">${html(source.sha256)}</span></li>`).join('');
  const period = [coverage.firstTime, coverage.lastTime].map(value => dateTime.format(new Date(value))).join(' 至 ');
  const metadata = `${html(model.reportId)} · v${html(model.edition)}`;
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>${html(model.title)} · ${html(model.reportId)} | Spec2Ship</title><style>${directoryStyles}
${styles}</style></head>
<body class="directory"><a class="skip" href="#overview">跳至报告概览</a>
<header class="mast"><div class="mast-inner"><span class="brand"><span class="brand-mark">S2</span>Spec2Ship <small>／　Risk Passport</small></span><span class="edition">${metadata}</span></div></header>
<main class="workspace">
<div class="query-bar"><label for="quick-query">查询 Risk Passport</label><form id="search" role="search" data-address="${html(report.subject.value.toLowerCase())}" data-report-id="${html(model.reportId.toLowerCase())}" data-me-id="${html(model.binding[0].info.did)}"><input id="quick-query" type="search" aria-label="查询本报告的地址、ME ID、报告编号或交易" placeholder="输入本报告的地址、ME ID、报告编号或交易" required><button>查询 ↗</button></form></div><p id="query-status" role="status" class="note"></p>
<section class="report-hero" aria-labelledby="title"><div><p class="report-scope"><span class="scope-dot"></span>ME Hub 主网 ／ 单地址 ／ ${number(coverage.blocks)} 区块</p>
<h1 class="buyer-question" id="title">${html(model.title)}</h1><p class="report-lead">${html(decision.title)}</p><p class="note">${html(model.mandateReview.label)}</p>
<dl class="metrics"><div><dt>已核实交易</dt><dd>${number(stats.transactionCount)}</dd></div><div><dt>转出</dt><dd>${number(stats.outCount)}</dd></div><div><dt>转入</dt><dd>${number(stats.inCount)}</dd></div></dl></div>
<aside class="passport" aria-label="地址护照"><div class="passport-top"><span>RISK PASSPORT</span><span>ME HUB</span></div>
<div class="passport-identity"><span class="passport-label">审查对象 · 单地址快照</span><h3>观察地址</h3><code>${html(report.subject.value)}</code></div>
<div class="passport-window"><span>观察区块</span><strong>${number(addressWindow.fromHeight)}–${number(addressWindow.throughHeight)}</strong></div>
<div class="passport-window"><span>快照截止（UTC）</span><strong>${html(coverage.lastTime.slice(0,19).replace('T',' '))}</strong></div>
<div class="passport-window"><span>登记 ME ID</span><strong>${html(model.binding[0].info.did)}</strong></div></aside></section>
<div class="report-toolbar"><nav class="section-switch" aria-label="报告视图">
<a href="#overview">概览</a><a href="#ledger">逐笔证据</a><a href="#scope">范围与核验</a></nav>
<div class="report-downloads"><a class="export" href="${html(model.pdfName)}">查看 PDF ↗</a><a class="export" href="${html(model.pdfName)}" download>下载 PDF ↓</a></div></div>
<section class="report-panel" id="overview"><div class="overview-layout"><div><h2>核验结论</h2><p>${html(decision.detail)} 观察期内共涉及 ${number(stats.counterpartyCount)} 个对手地址。</p><a class="inline-action" href="#ledger">查看逐笔证据 →</a></div>
<dl class="assessment">${field('已核实收付', number(stats.transactionCount)+' 笔')}${field('转出合计', number(stats.outAmount)+' umec')}${field('转入合计', number(stats.inAmount)+' umec')}${field('委托执行', model.mandateReview.label)}</dl></div>
<div class="category-overview" id="activities"><h2>行为分类</h2><p>登记归属是截止高度的状态。交易明细只统计观察窗内识别出的动作。</p>
<table class="category-table"><thead><tr><th>行为类别</th><th>记录数</th><th>核验状态</th><th>证据说明</th></tr></thead><tbody>${categories}</tbody></table></div></section>
<section class="report-panel" id="ledger"><div class="head"><h2>逐笔证据</h2><p class="note">${number(stats.counterpartyCount)} 个不同对手地址 · 单位 umec</p></div>
<div class="controls" hidden><label>行为类别 <select id="category-filter"><option value="">全部类别</option>${model.sections.map(s=>`<option>${html(s.name)}</option>`).join('')}</select></label><div class="filter-line"><div class="group" role="group" aria-label="筛选收付方向">
<button type="button" data-filter="all" aria-pressed="true">全部 ${number(stats.transactionCount)}</button><button type="button" data-filter="out" aria-pressed="false">转出 ${number(stats.outCount)}</button><button type="button" data-filter="in" aria-pressed="false">转入 ${number(stats.inCount)}</button></div>
<label class="search"><input type="search" aria-label="搜索明细编号、区块、哈希、金额或对手地址" placeholder="搜索编号、区块、哈希或地址"></label></div><p class="result-count" role="status" aria-live="polite"></p></div>
<div class="record-head" aria-hidden="true"><span>索引</span><span>区块</span><span>方向</span><span>金额</span><span class="counter-head">对手地址</span><span></span></div>${rows}</section>
<section class="report-panel" id="scope"><div class="head"><h2>范围与证据</h2></div><dl class="scope">
${field('观察时间（北京）', period)}
${field('区块核对', number(coverage.blocks) + ' 个连续区块，核对 ' + number(coverage.adjacentParentHashesChecked) + ' 处相邻区块连接。来源为单一节点。')}
${field('全窗解析范围', number(report.coverage.windowMessages) + ' 条顶层消息中，角色规则支持 ' + number(report.coverage.supportedMessages) + ' 条，另有 ' + number(report.coverage.unsupportedMessages) + ' 条未覆盖。')}
${field('登记与归属', model.identity)}
${field('未覆盖事项', '观察窗外交易、内部调用、链下任务和资产负债。')}
${field('规则版本', report.ruleVersion, true)}</dl>
<ul class="sources">${sources}</ul>
<div id="authenticity"><!--SIGNATURE_PANEL--></div></section>
<footer class="signature-line"><span>Spec2Ship · ${metadata}</span><span>出具于 ${html(model.issuedOn)}</span></footer>
</main><script>${behaviour}</script></body></html>`;
}
