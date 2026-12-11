/** Paged counterpart of the single-address institutional report. */
const formatInteger = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const beijingTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

const pageStyle = `
  @page { size: A4; margin: 0; }
  :root { --ink:#192d32; --muted:#42595c; --teal:#07534f; --rule:#c8d6d3; --pale:#edf4f1; }
  * { box-sizing:border-box; }
  html, body { padding:0; margin:0; }
  body { color:var(--ink); font:10.5pt/1.58 "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .sheet { width:210mm; height:296.8mm; position:relative; padding:13mm 16mm 18mm; break-after:page; }
  .sheet:last-child { break-after:auto; }
  h1,h2,h3,p { margin:0; }
  h1,h2 { font-family:"Songti SC","Noto Serif CJK SC","STSong",serif; line-height:1.18; letter-spacing:.02em; font-weight:700; }
  h1 { font-size:29pt; }
  h2 { font-size:23pt; }
  h3 { font-size:12pt; line-height:1.4; font-weight:600; margin:6mm 0 2.4mm; }
  .folio, footer { display:flex; align-items:baseline; justify-content:space-between; gap:3mm; }
  .folio { border-bottom:1.8pt solid var(--teal); padding-bottom:3.2mm; margin-bottom:7mm; }
  .brand { font:700 14pt/1.1 Georgia,serif; letter-spacing:-.03em; }
  .folio-id,.mono,.hash,.address,.number,.stat-value { font-variant-numeric:tabular-nums; }
  .folio-id,.mono,.hash,.address { font-family:"SFMono-Regular",Menlo,monospace; }
  .folio-id { font-size:8.1pt; color:var(--muted); }
  .strap { font-size:9.2pt; color:var(--teal); margin-bottom:2.3mm; font-weight:600; }
  .subtitle { color:var(--muted); font-size:10.5pt; margin:3mm 0 0; }
  .subject { margin:6mm 0; padding:3.3mm 0; border-top:1px solid var(--rule); border-bottom:1px solid var(--rule); }
  .field { display:grid; grid-template-columns:27mm 1fr; gap:2mm; align-items:baseline; }
  .field + .field { margin-top:1.3mm; }
  .label { font-size:9.4pt; color:var(--muted); }
  .address { font-size:10.5pt; color:var(--ink); }
  .decision { background:var(--pale); border-left:2.5pt solid var(--teal); padding:4mm 5mm; margin:4mm 0; }
  .decision strong { display:block; font-size:14pt; margin-bottom:1.7mm; line-height:1.35; color:var(--teal); }
  .stats { display:grid; grid-template-columns:repeat(3,1fr); border-bottom:1px solid var(--rule); padding:0 0 3mm; }
  .stat-value { font:500 24pt/1.15 Georgia,serif; color:var(--teal); }
  .stat-label { font-size:9.5pt; display:block; color:var(--muted); margin-top:1mm; }
  .summary { display:grid; grid-template-columns:1fr 1fr; column-gap:8mm; }
  .summary h3 { margin-top:4.5mm; }
  .brief { font-size:10pt; line-height:1.55; }
  table { border-collapse:collapse; width:100%; table-layout:fixed; }
  th { font-size:9pt; color:var(--muted); text-align:left; font-weight:500; }
  td, th { vertical-align:top; border-bottom:1px solid var(--rule); padding:2.5mm 0; }
  td { font-size:10pt; line-height:1.48; }
  td:not(:last-child), th:not(:last-child) { padding-right:3mm; }
  .number { text-align:right; font-family:Arial,"PingFang SC",sans-serif; }
  .note { font-size:9.1pt; line-height:1.55; color:var(--muted); }
  .treatment { color:var(--teal); font-weight:600; }
  .method { display:grid; grid-template-columns:33mm 1fr; gap:2.2mm 4mm; margin:0; font-size:10pt; }
  .method dt { color:var(--muted); }
  .method dd { margin:0; }
  .source { padding:1.8mm 0; border-bottom:1px solid var(--rule); }
  .source b { display:block; font-size:9.5pt; font-weight:500; }
  .source .hash { font-size:8.1pt; display:block; }
  .refs { margin-top:4mm; }
  footer { position:absolute; bottom:8mm; left:16mm; right:16mm; color:var(--muted); font-size:8.1pt; border-top:1px solid var(--rule); padding-top:2mm; }
  .page-no { color:var(--teal); font:600 8.6pt/1.5 Menlo,monospace; }
  .evidence-table { margin-top:4mm; }
  .evidence-table td { padding:2.15mm 0; vertical-align:middle; }
  .evidence-table td:nth-child(2) { padding-right:2mm; }
  .ref { color:var(--teal); font:600 9pt Menlo,monospace; }
  .height { font-size:9.7pt; font-weight:600; line-height:1.25; }
  .hash-line, .party { display:block; font:8.15pt/1.32 Menlo,"SFMono-Regular",monospace; word-break:break-all; }
  .hash-line { text-decoration:none; color:var(--teal); }
  .party { font-size:7.9pt; line-height:1.4; color:var(--muted); }
  .party-label { font-family:"PingFang SC",sans-serif; }
  .flow { font:600 11pt/1.25 Arial,sans-serif; margin-bottom:1mm; }
  .flow-label { font-size:8.8pt; color:var(--muted); }
  .appendix-note { margin-top:3mm; }
`;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function number(value) { return formatInteger.format(BigInt(value)); }
function localTime(value) { return beijingTime.format(new Date(value)); }

function observationPeriod(coverage) {
  const start = localTime(coverage.firstTime);
  const end = localTime(coverage.lastTime);
  const sameDay = start.slice(0, 10) === end.slice(0, 10);
  return start + ' 至 ' + (sameDay ? end.slice(11) : end) + '（北京时间）';
}

function subjectField(label, value, className = '') {
  return `<div class="field"><span class="label">${label}</span><span class="${className}">${escapeHtml(value)}</span></div>`;
}

function stat(count, label) {
  return `<div><span class="stat-value">${number(count)}</span><span class="stat-label">${label}</span></div>`;
}

function page(model, title, body, index, total) {
  return `<section class="sheet" aria-label="${escapeHtml(title)}">
    <header class="folio"><div class="brand">Spec2Ship</div><div class="folio-id">${escapeHtml(model.reportId)} &nbsp; / &nbsp; v${escapeHtml(model.edition)}</div></header>
    ${body}
    <footer><span>Spec2Ship Risk Passport &nbsp; · &nbsp; ${escapeHtml(title)}</span><span class="page-no">${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span></footer>
  </section>`;
}

function overview(model) {
  const { report, coverage, stats, decision } = model;
  return `
    <div class="strap">Risk Passport　/　单地址</div>
    <h1>${escapeHtml(model.title)}</h1>
    <p class="subtitle">机构审核用　·　ME Hub 主网</p>
    <div class="subject">
      ${subjectField('观察地址', report.subject.value, 'address')}
      ${subjectField('观察期间', observationPeriod(coverage))}
      ${subjectField('区块范围', number(coverage.first) + ' 至 ' + number(coverage.last) + '　共 ' + number(coverage.blocks) + ' 个连续区块')}
      ${subjectField('报告日期', model.issuedOn)}
    </div>
    <h3>观察结论</h3>
    <div class="decision"><strong>${escapeHtml(decision.title)}</strong><p>${escapeHtml(decision.detail)} ${escapeHtml(model.mandateReview.label)}</p></div>
    <h3>地址收付概况</h3>
    <div class="stats">${stat(stats.transactionCount, '命中交易（去重）')}${stat(stats.outCount, '转出笔数')}${stat(stats.inCount, '转入笔数')}</div>
    <table aria-label="原生资产收付金额"><colgroup><col style="width:28%"><col style="width:30%"><col></colgroup><thead><tr><th>资金方向</th><th>地址角色</th><th class="number">已确认金额（umec）</th></tr></thead>
      <tbody><tr><td>转出</td><td>付款方</td><td class="number">${number(stats.outAmount)}</td></tr><tr><td>转入</td><td>收款方</td><td class="number">${number(stats.inAmount)}</td></tr></tbody></table>
    <div class="summary"><div><h3>审阅依据</h3><p class="brief">共涉及 ${number(stats.counterpartyCount)} 个不同对手地址。逐笔比对交易回执、资金方向及金额。附录列出完整交易哈希。</p></div>
      <div><h3>登记归属</h3><p class="brief">${escapeHtml(model.identity)}</p></div></div>`;
}

function methodology(model) {
  const { coverage, report } = model;
  const sourceList = model.evidence.map(source => `<div class="source"><b>${escapeHtml(source.label)}</b><code class="hash">${escapeHtml(source.sha256)}</code></div>`).join('');
  const scope = model.sections.map(section => `<tr><td><b>${escapeHtml(section.name)}</b></td><td class="treatment">${section.refs.length} 条 · ${escapeHtml(section.status)}</td><td>${escapeHtml(section.description)}</td></tr>`).join('');
  return `<div class="strap">审核依据</div><h2>行为分类与证据范围</h2>
    <table style="margin-top:2mm" aria-label="行为分类"><colgroup><col style="width:24%"><col style="width:22%"><col></colgroup><thead><tr><th>行为类别</th><th>本地址记录</th><th>可得结论</th></tr></thead><tbody>${scope}</tbody></table>
    <p class="note">登记归属是截止高度的状态。交易明细只统计观察窗内识别出的动作。</p>
    <h3>数据如何取得</h3>
    <dl class="method">
      <dt>节点与期间</dt><dd>在 ME Hub 单节点归档中读取 ${number(coverage.blocks)} 个连续区块，核对 ${number(coverage.adjacentParentHashesChecked)} 对相邻区块的父哈希。截止区块 ${number(coverage.last)}。</dd>
      <dt>消息覆盖</dt><dd>全窗 ${number(coverage.distinctTransactions)} 笔交易、${number(coverage.chainMessages)} 条顶层消息。角色规则覆盖 ${number(report.coverage.supportedMessages)} 条，其余 ${number(coverage.unsupportedMessages)} 条未按角色解析。</dd>
      <dt>归属与计数</dt><dd>按消息中的付款、收款地址匹配主体，用交易哈希去重。按资金方向分别加总已确认的原生币金额。</dd>
      <dt>适用边界</dt><dd>本期仅覆盖这一地址及窗口。受托身份、机构其他钱包、链下结算或未解析的合约内部活动仍需其他资料。</dd>
    </dl>
    <h3>复核与版本</h3>
    <p class="brief">规则版本为 <span class="mono">${escapeHtml(report.ruleVersion)}</span>。配套电子版可在本机核验收到的 PDF 和报告数据。签发地址的机构身份需通过独立渠道确认。</p>
    ${model.issuer ? `<p class="note">试阅签发地址　<span class="mono">${escapeHtml(model.issuer)}</span></p>` : ''}
    <div class="refs"><h3>归档依据摘要 · SHA-256</h3>${sourceList}</div>`;
}

function evidencePage(model, rows, offset) {
  const ledger = rows.map(row => {
    const txHref = 'https://explorer.mec.me/en-US/transactions/' + encodeURIComponent(row.hash) + '?netType=hub';
    const direction = row.direction === 'in' ? '转入' : '转出';
    const result = row.code === 0 ? '已确认' : row.code == null ? '待核' : '失败';
    return `<tr><td class="ref">${escapeHtml(row.ref)}</td><td>
      <div class="height">区块 ${number(row.height)}　<span class="note">消息序号 ${number(row.index)}</span></div>
      <a href="${escapeHtml(txHref)}" class="hash-line">${escapeHtml(row.hash)}</a><span class="party"><span class="party-label">${row.direction === 'in' ? '付款地址' : '收款地址'}　</span>${escapeHtml(row.counterparty)}</span>
      </td><td class="number"><div class="flow">${number(row.amount)}</div><span class="flow-label">${direction} · ${result}</span></td></tr>`;
  }).join('');
  const last = offset + rows.length;
  return `<div class="strap">证据附录　/　${number(offset + 1)} 至 ${number(last)}，共 ${number(model.rows.length)} 条</div>
    <h2>逐笔交易索引</h2>
    <p class="subtitle">本页均为原生币收付，字典基础标签「${escapeHtml(model.bankLabel.title)}」。点击哈希可复核链上记录。</p>
    <table class="evidence-table" aria-label="逐笔明细"><colgroup><col style="width:8%"><col style="width:72%"><col style="width:20%"></colgroup>
    <thead><tr><th>索引</th><th>区块、交易哈希及对手地址</th><th class="number">金额（umec）</th></tr></thead><tbody>${ledger}</tbody></table>
    <p class="note appendix-note">资金方向均以本报告主体为准。每条消息的回执和转账事件可在交互电子版展开查看。</p>`;
}

export function renderPrint(model) {
  const entriesPerPage = 10;
  const appendixPages = [];
  for (let offset = 0; offset < model.rows.length; offset += entriesPerPage) {
    appendixPages.push(evidencePage(model, model.rows.slice(offset, offset + entriesPerPage), offset));
  }
  const sections = [
    ['地址与观察结论', overview(model)],
    ['行为分类与证据范围', methodology(model)],
    ...appendixPages.map(content => ['逐笔交易索引', content])
  ];
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(model.reportId)} · ${escapeHtml(model.title)}</title><style>${pageStyle}</style></head><body>${sections.map(([title, body], index) => page(model, title, body, index + 1, sections.length)).join('')}</body></html>`;
}
