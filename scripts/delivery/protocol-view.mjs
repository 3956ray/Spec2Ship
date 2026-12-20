import { displayProtocol } from './protocol-copy.mjs';
import { gradeBands } from '../../src/passport/protocol/behavior.mjs';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('protocol-view.css', import.meta.url), 'utf8');
const interactive = readFileSync(new URL('protocol-view.js', import.meta.url), 'utf8');

const esc = s => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const safeJson = obj => JSON.stringify(obj)
  .replaceAll('<', '\\u003c')
  .replaceAll('>', '\\u003e')
  .replaceAll('&', '\\u0026')
  .replaceAll('\u2028', '\\u2028')
  .replaceAll('\u2029', '\\u2029');

const n = x => Number(x ?? 0).toLocaleString('en-US');

function utc(t) {
  if (!t) return '—';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? String(t) : d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

function shortId(s) {
  const str = String(s ?? '');
  return str.length > 20 ? str.slice(0, 10) + '…' + str.slice(-6) : str;
}

const line = (a, b) => `<div class="line"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;

function linkLabel(t, url, protocolName) {
  const s = String(url ?? '');
  if (protocolName === 'ME Guardian' || s.includes('/verify') || s.includes('verifier')) {
    return t("查看回执 ↗","View receipt ↗");
  }
  return t("查看原交易 ↗","View transaction ↗");
}

function resultTone(result) {
  if (result === '成功') return 'ok';
  if (result === '拒绝') return 'warn';
  if (result === '失败') return 'bad';
  if (result === '待核') return 'warn';
  return 'neutral';
}

function chainTone(chain) {
  if (chain === '成功') return 'ok';
  if (chain === '失败') return 'bad';
  return 'warn';
}

function buildLead(p,t) {
  const {outcomes:o,score:s}=p;
  if (!o.total) return t('观察期内没有记录。','No records in this period.');
  if (p.name==='ME Guardian') return t('金库根据收款地址与签名授权决定是否付款。','The vault checks the recipient and the signer’s authority before it pays.');
  const count=s.sample;
  return count?t(`${n(count)} 笔交易参与计分。收款和冻结拦截单列。`,
    `The score covers ${n(count)} ${count===1?'transaction':'transactions'}. Incoming transfers and requests blocked by a credit freeze are excluded.`)
    :t('本次没有符合计分条件的交易。','No transactions qualify for scoring.');
}

function renderFindings(t, findings) {
  if (!Array.isArray(findings) || !findings.length) return '';
  const items = findings.slice(0, 3);
  return `<div class="findings">
    <div class="findings-title">${t("审查要点","Review highlights")}</div>
    <ul>${items.map(f => `<li><b>${esc(f.id)}</b>${esc(f.text)}</li>`).join('')}</ul>
  </div>`;
}

function renderBreakdownTable(t, rows, isGuardian) {
  const byAction = new Map();
  for (const row of rows) {
    const key = row.action || t('其他','Other');
    if (!byAction.has(key)) {
      byAction.set(key, { action: key, total: 0, chainOk: 0, chainFail: 0, resOk: 0, resDenied: 0, resFail: 0, resOther: 0 });
    }
    const g = byAction.get(key);
    g.total++;
    if (row.chain === '成功') g.chainOk++;
    else if (row.chain === '失败') g.chainFail++;
    if (row.result === '成功') g.resOk++;
    else if (row.result === '拒绝') g.resDenied++;
    else if (row.result === '失败') g.resFail++;
    else g.resOther++;
  }
  const body = Array.from(byAction.values()).map(g => `<tr>
    <td>${esc(g.action)}</td>
    <td>${n(g.total)}</td>
    <td data-zero="${g.chainOk === 0}">${n(g.chainOk)}</td>
    <td data-zero="${g.chainFail === 0}">${n(g.chainFail)}</td>
    <td data-zero="${g.resOk === 0}">${n(g.resOk)}</td>
    <td data-zero="${g.resDenied === 0}">${n(g.resDenied)}</td>
    <td data-zero="${g.resFail === 0}">${n(g.resFail)}</td>
    <td data-zero="${g.resOther === 0}">${n(g.resOther)}</td>
  </tr>`).join('');
  return `<h2>${t("交易概览","Transaction summary")}</h2>
    <div class="table-scroll"><table>
      <thead>
        <tr>
          <th>${t("操作类型","Action")}</th>
          <th>${t("总条数","Total")}</th>
          <th>${t("链上成功","On‑chain success")}</th>
          <th>${t("链上失败","On‑chain failure")}</th>
          <th>${isGuardian?t("已付款","Paid"):t("业务成功","Completed")}</th>
          <th>${t("拦截","Blocked")}</th>
          <th>${t("业务失败","Failed")}</th>
          <th>${t("其他","Other")}</th>
        </tr>
      </thead>
      <tbody>${body || `<tr><td colspan="8">${t("暂无记录","No records")}</td></tr>`}</tbody>
    </table></div>
    <p class="note">${isGuardian?t('链上成功表示请求已提交，付款结果以金库决定为准。','A successful transaction records the request. The vault decides whether to pay.'):
      t('链上状态反映交易是否执行，业务结果反映借款、还款等操作的处理结果。','On-chain status shows whether the transaction ran. A loan blocked by a credit freeze can appear as a failed transaction.')}</p>`;
}

function renderIdChips(t, ids, label, tone, print) {
  if (!Array.isArray(ids) || !ids.length) return '';
  const shown = ids.slice(0, 6);
  const rest = ids.length - shown.length;
  const chips = shown.map(id => print
    ? `<span class="badge"${tone ? ` data-tone="${tone}"` : ''}>${esc(id)}</span>`
    : `<button type="button" class="id-chip" data-jump-id="${esc(id)}"${tone ? ` data-tone="${tone}"` : ''}>${esc(id)}</button>`
  ).join('');
  const suffix = rest > 0 ? `<span>+${n(rest)}</span>` : '';
  return `<div class="dim-ids"><span>${esc(label)} </span>${chips}${suffix}</div>`;
}

function renderScoreSection(t, p, print, policy) {
  const s = p.score || {};
  const dims = Array.isArray(s.dimensions) ? s.dimensions : [];
  const isGuardian = p.name === 'ME Guardian';

  const dimCards = dims.map(d => {
    let headRight = '';
    if (!isGuardian) {
      const weightText = d.weight !== undefined && d.weight !== null ? `${t('权重','Weight')} ${d.weight}%` : '';
      const scoreText = (d.points !== null && d.points !== undefined)
        ? t(`${d.points} 分`,`${d.points} pts`)
        : (d.pending?.length ? t('待确认','Pending') : t('不适用','N/A'));
      headRight = [weightText, scoreText].filter(Boolean).join(' · ');
    }
    const idGroups = [
      renderIdChips(t, d.adverse, t("未达标","Exceptions"), 'warn', print),
      renderIdChips(t, d.pending, t("待确认","Pending"), 'warn', print),
      (!d.adverse?.length && !d.pending?.length) ? renderIdChips(t, d.ids, t("交易","Transactions"), '', print) : '',
    ].filter(Boolean).join('');

    return `<div class="dim-card">
      <div class="dim-head">
        <strong>${esc(d.name)}</strong>
        ${headRight ? `<span class="dim-score">${esc(headRight)}</span>` : ''}
      </div>
      <div class="dim-detail">${esc(d.detail || '—')}</div>
      ${idGroups}
    </div>`;
  }).join('');

  const heading = isGuardian ? t('付款审查','Payment review') : t('评分依据','Score breakdown');
  const cards = `<h2>${heading}</h2><div class="dim-grid">${dimCards}</div>`;
  if (isGuardian) return cards;
  const scale = gradeBands(policy).map(({letter,min,max})=>{
    const range=max===null?'≥ '+min:min===0?'< '+max:min+'–'+(max-0.1);
    return `<span data-grade="${letter}"><b>${letter}</b> ${esc(range)}</span>`;
  }).join('');
  const formula = t('行为分 = 100 × Σ（各项达标率 × 权重）÷ Σ 适用权重',
    'Score = 100 × Σ (rate × weight) ÷ Σ applicable weights');
  const note = t('各项按实际比例计算，最终分数保留一位小数，舍去余数。',
    'Each rate is the share of cases that met the criterion. Only applicable categories count. The final score is rounded down to one decimal place.');
  const conditions = t(s.eligibility,`At least ${policy.minDimensions} categories covering at least ${policy.minWeight}% of the weight, with ${policy.minObservations} or more observations each. At least ${policy.minTransactions} distinct transactions across ${policy.minDays} UTC dates. Missing evidence, conflicting permissions or an incorrect approval prevent a grade.`);
  return `${cards}<div class="basis-box">
    <h3>${t('计分方式','Scoring method')}</h3>
    <p><strong>${esc(formula)}</strong></p>
    <p>${esc(note)}</p>
    <div class="grade-scale">${scale}</div>
    <h3>${t('分级条件','Grading criteria')}</h3>
    <p>${esc(conditions)}</p>
  </div>`;
}

function renderControlSection(t, control, isGuardian = false) {
  if (!control || !control.total) return '';
  return `<h2>${isGuardian ? t('场景结果','Scenario results') : t('冻结拦截','Credit freeze checks')}</h2>
    <div class="control-grid">
      <div class="control-cell"><strong>${n(control.matched)} / ${n(control.total)}</strong>${t("符合预期","Matched")}</div>
      <div class="control-cell"><strong>${n(control.allowed)}</strong>${t("放行","Allowed")}</div>
      <div class="control-cell"><strong>${n(control.blocked)}</strong>${t("拦截","Blocked")}</div>
      <div class="control-cell"><strong>${n(control.falseAllow)}</strong>${t("误放","Wrongly allowed")}</div>
      <div class="control-cell"><strong>${n(control.falseDeny)}</strong>${t("误拒","Wrongly blocked")}</div>
      <div class="control-cell"><strong>${n(control.unknown)}</strong>${t("待确认","Pending")}</div>
    </div>
    ${control.note ? `<p class="note">${esc(control.note)}</p>` : ''}`;
}

function renderIdentitySection(t, id) {
  if (!id) return '';
  const fields = [
    id.role ? line(t("角色","Role"), id.role) : '',
    id.label ? line(t("说明","Details"), id.label) : '',
    id.contract ? line(t("协议合约","Contract"), id.contract) : '',
    id.owner ? line(t("持有人","Owner"), id.owner) : '',
    id.signer ? line(t("签名地址","Signer"), id.signer) : '',
    id.registry ? line(t("注册合约","Registry"), id.registry) : '',
    id.agentId ? line(t("应用内编号","Application ID"), id.agentId) : '',
  ].filter(Boolean).join('');

  const ercFields = id.erc8004 ? [
    id.erc8004.chainId !== undefined && id.erc8004.chainId !== null ? line(t("外部链编号","Chain ID"), String(id.erc8004.chainId)) : '',
    id.erc8004.agentId ? line(t("外部编号","Agent ID"), String(id.erc8004.agentId)) : '',
    id.erc8004.registry ? line(t("登记合约","Registry"), id.erc8004.registry) : '',
    id.erc8004.owner ? line(t("持有人","Owner"), id.erc8004.owner) : '',
    id.erc8004.wallet ? line(t("收款地址","Receiving wallet"), id.erc8004.wallet) : '',
    id.erc8004.block !== undefined && id.erc8004.block !== null ? line(t("登记区块","Block"), n(id.erc8004.block)) : '',
    id.erc8004.relation ? line(t("关联说明","Relationship"), id.erc8004.relation) : '',
  ].filter(Boolean).join('') : '';

  const ercBlock = id.erc8004
    ? `<div class="card">
        <h3>${t("ERC-8004 登记","ERC-8004 registration")}</h3>
        ${ercFields}
        <p class="note">${t("登记信息不能证明操作由自动化程序执行。","Registration alone does not establish automated control.")}</p>
      </div>`
    : `<p class="note">${t("未关联 ERC-8004 登记。","No linked ERC-8004 registration.")}</p>`;

  if (!id.erc8004) {
    return `<h2>${t("身份与授权","Identity and authorization")}</h2>
      <div class="card">
        <h3>${t("协议内身份","Protocol identity")}</h3>
        ${fields}
        ${ercBlock}
      </div>`;
  }

  return `<h2>${t("身份与授权","Identity and authorization")}</h2>
    <div class="grid-2">
      <div class="card">
        <h3>${t("协议内身份","Protocol identity")}</h3>
        ${fields}
        <p class="note">${t("授权记录说明权限范围，无法确认实际操作者。","Permissions alone do not identify the operator.")}</p>
      </div>
      ${ercBlock}
    </div>`;
}

function renderTimelineItems(t, timeline, protocolName) {
  if (!timeline.length) return `<p class="note">${t('未发现授权变更。','No changes recorded.')}</p>`;
  return `<div class="timeline-list">${timeline.map(item => {
    const link = item.url
      ? `<a href="${esc(item.url)}" target="_blank" rel="noopener">${linkLabel(t, item.url, protocolName)}</a>`
      : `<span class="mono">${esc(shortId(item.txHash))}</span>`;
    return `<div class="timeline-item">
      <div class="timeline-head">
        <strong>${esc(item.action)}</strong>
        ${link}
      </div>
      <div class="timeline-meta">${t("区块","Block")} ${n(item.height)} · ${esc(utc(item.time))} · ${t("执行方","By")} <span class="mono">${esc(shortId(item.actor))}</span></div>
      <p style="margin:4px 0 0">${esc(item.detail)}</p>
    </div>`;
  }).join('')}</div>`;
}

export function renderProtocol(model, print = false, {lang='zh-CN',pdfFile=lang==='en'?model.protocolInput.kind+'.pdf':'指定地址风险护照.pdf'}={}) {
  const t = (zh,en) => lang==='en'?en:zh;
  const p = displayProtocol(model.protocol,lang);
  if (!/^[a-zA-Z0-9_\u4e00-\u9fff -]+\.pdf$/.test(pdfFile)) throw Error('Invalid PDF filename');
  const rows = Array.isArray(p.rows) ? p.rows : [];
  const timeline = Array.isArray(p.timeline) ? p.timeline : [];
  const warnings = Array.isArray(p.warnings) ? p.warnings : [];
  const findings = Array.isArray(p.findings) ? p.findings : [];
  const outcomes = p.outcomes || {
    successes: rows.filter(r => r.result === '成功').length,
    denied: rows.filter(r => r.result === '拒绝').length,
    failed: rows.filter(r => r.result === '失败').length,
    pending: rows.filter(r => r.result === '待核').length,
    excluded: rows.filter(r => r.result === '不计分').length,
    total: rows.length,
  };
  const s = p.score || { points: null, grade: null, label: '', headline: t('评估结果','Result'), summary: '—', reason: '' };
  const subjectAddr = p.subject || model?.subject?.value || '';
  const networkLabel = p.networkLabel || model?.network || 'ME Hub';
  const reportId = model?.reportId || '';
  const edition = model?.purpose === 'pilot' ? t('机构试点','Pilot') : t('本地试阅','Demo');
  const isGuardian = p.name === 'ME Guardian';
  const scoreState = s.points === null || s.points === undefined ? 'unrated' : 'rated';
  const lead = buildLead(p,t);
  const titleText = isGuardian?t('ME Guardian 报告','ME Guardian Report'):t('Rillo 地址行为报告','Rillo Address Activity Report');

  const head = `<header><b><i class="brand-mark">S2</i> Spec2Ship / Risk Passport</b><span class="edition-pill">${esc(edition)}${reportId ? ` · ${esc(reportId)}` : ''}</span></header>`;
  const warnBox = (p.partial || warnings.length)
    ? `<div class="notice"><strong>${t("覆盖情况","Coverage")}</strong>${warnings.length ? `<ul>${warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : `<span>${t('部分历史记录缺失。','Some records are missing.')}</span>`}</div>`
    : '';

  const hero = `<section class="hero">
    <div>
      <h1>${esc(titleText)}</h1>
      <small class="scope-line"><em class="status-dot" data-partial="${Boolean(p.partial)}"></em><strong>${esc(networkLabel)}</strong> / ${esc(p.scope || t('观察样本','Sample'))}${p.partial ? t(' · 部分结果',' · Partial coverage') : ''}</small>
      <p class="lead">${esc(lead)}</p>
      <div class="metrics">
        <div><strong>${n(outcomes.total ?? rows.length)}</strong>${t("记录","Records")}</div>
        <div><strong>${n(outcomes.successes ?? 0)}</strong>${isGuardian ? t('付款','Paid') : t('成功','Successful')}</div>
        <div><strong>${n(outcomes.denied ?? 0)}</strong>${t("拦截","Blocked")}</div>
      </div>
      ${renderFindings(t, findings)}
    </div>
    <aside class="passport">
      <small>RISK PASSPORT / ${esc(networkLabel)}</small>
      <div class="passport-subject-head">
        <h2>${t("观察地址","Address")}</h2>
        ${p.identity?.role ? `<span class="badge" data-tone="ok">${esc(p.identity.role)}</span>` : ''}
      </div>
      <code>${esc(subjectAddr)}</code>
      <div class="execution" data-state="${scoreState}"${s.grade && s.headline ? ` aria-label="${esc(s.headline)}"` : ''}>
        <div class="execution-top">
          ${s.grade && s.points !== null && s.points !== undefined
            ? `<span class="grade" data-grade="${esc(s.grade)}" aria-label="${esc(s.label || s.grade)}">${esc(s.grade)}</span><div class="points">${esc(`${s.points}%`)}</div>`
            : `<small>${esc(s.headline || '行为评估')}</small><div class="points">${esc(s.summary || '—')}</div>`}
        </div>
        ${!s.grade && s.label ? `<div class="execution-grade">${esc(s.label)}</div>` : ''}
        ${s.reason && !isGuardian ? `<div class="exec-counts">${esc(s.reason)}</div>` : ''}
      </div>
      ${line(t("数据截至","As of"), utc(p.cutoff))}
      ${line(t("观察范围","Scope"), p.scope || '—')}
      ${p.partial ? line(t("覆盖状态","Coverage"), t("部分记录未能完整读取","Incomplete history")) : ''}
    </aside>
  </section>`;

  const docTitle = `${esc(titleText)}`;
  const headTag = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${docTitle}</title><style>${css}</style></head>`;

  if (print) {
    const combined = isGuardian && rows.length > 0 && rows.length <= 3;
    const pages = [
      `${warnBox}${hero}${renderBreakdownTable(t, rows, isGuardian)}`,
      `${renderScoreSection(t, p, true, model.scoring.policy)}${renderControlSection(t, p.control, isGuardian)}`,
    ];

    if (timeline.length) {
      const firstLimit = p.identity?.erc8004 ? 3 : 5;
      const firstChunk = timeline.slice(0, firstLimit);
      pages.push(`${renderIdentitySection(t, p.identity)}<h2>${t("授权时间线","Authorization history")}${timeline.length > firstLimit ? ` · 1–${firstLimit}` : ''}</h2>${renderTimelineItems(t, firstChunk, p.name)}`);
      const perTimeline = 5;
      for (let i = firstLimit; i < timeline.length; i += perTimeline) {
        const chunk = timeline.slice(i, i + perTimeline);
        pages.push(`<h2>${t("授权时间线","Authorization history")} · ${i + 1}–${i + chunk.length}</h2>${renderTimelineItems(t, chunk, p.name)}`);
      }
    } else {
      pages.push(`${renderIdentitySection(t, p.identity)}`);
    }

    const perPage = isGuardian ? 4 : 6;
    for (let i = 0; i < rows.length; i += perPage) {
      const chunk = rows.slice(i, i + perPage);
      const listHtml = chunk.map(row => {
        const link = row.url
          ? `<a href="${esc(row.url)}">${linkLabel(t, row.url, p.name)}</a>`
          : `<span class="mono">${esc(shortId(row.txHash))}</span>`;
        const recipientLine = (isGuardian && (row.proof?.approvedRecipient || row.proof?.recipient))
          ? `<div class="entry-sub">
              ${row.proof.approvedRecipient ? `<span>${t("核准收款 ","Approved recipient ")}<span class="mono">${esc(shortId(row.proof.approvedRecipient))}</span></span>` : ''}
              ${row.proof.recipient ? `<span>${t("申请收款 ","Requested recipient ")}<span class="mono">${esc(shortId(row.proof.recipient))}</span></span>` : ''}
            </div>`
          : '';
        return `<div class="entry-card">
          <div class="entry-top">
            <div class="entry-title">
              <span>${esc(row.id)}</span>
              <span>${esc(row.action)}</span>
              <span class="badge" data-tone="${resultTone(row.result)}">${t("业务 · ","Outcome · ")}${esc(row.resultText)}</span>
              <span class="badge" data-tone="${chainTone(row.chain)}">${t("链上 · ","Chain · ")}${esc(row.chainText)}</span>
            </div>
            <div>${link}</div>
          </div>
          <div class="entry-sub">
            <span>${esc(utc(row.time))} · ${t("区块","Block")} ${n(row.height)} · ${esc(row.role)}</span>
            <span>${esc(row.detail)}</span>
          </div>
          ${recipientLine}
          ${row.review ? `<div class="entry-review">${t("说明 · ","Note · ")}${esc(row.review)}</div>` : ''}
          <div class="entry-sub">
            <span>${t("授权 · ","Authorization · ")}${esc(row.authorization || '—')}</span>
            <span class="mono">${esc(shortId(row.actor))}</span>
          </div>
        </div>`;
      }).join('');
      const entries = `<h2>${t("交易索引 · ","Transaction index · ")}${esc(chunk[0].id)} – ${esc(chunk.at(-1).id)}</h2>${listHtml}`;
      if (combined) pages[1] += entries;
      else pages.push(entries);
    }

    const footerPrefix = [reportId, p.name || 'Protocol', networkLabel].filter(Boolean).join(' · ');
    return `${headTag}<body class="print">${pages.map((page, idx) => `<article${combined && idx===1?' class="combined"':''}>${head}${page}<footer><span>${esc(footerPrefix)}</span><b>${idx + 1} / ${pages.length}</b></footer></article>`).join('')}</body></html>`;
  }

  const uniqueActions = Array.from(new Set(rows.map(r => r.action).filter(Boolean)));
  const actionOptions = uniqueActions.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');

  const payload = {
    reportId: model?.reportId,
    subject: model?.subject,
    network: model?.network,
    throughHeight: model?.throughHeight,
    revision: model?.revision,
    purpose: model?.purpose,
    issuer: model?.issuer,
    protocol: model.protocol,
    rows: model.protocol.rows,
  };

  return `${headTag}<body>
    <a class="skip-link" href="#main-content">${t("跳至正文","Skip to content")}</a>
    ${head}
    ${warnBox}
    <main id="main-content">
      ${hero}
      <nav class="view-nav" aria-label="${t("报告视图","Report sections")}">
        <div class="tab-rail" role="tablist" aria-label="${t("报告视图","Report sections")}">
          <button type="button" role="tab" id="tab-overview" aria-controls="overview" aria-selected="true" tabindex="0" data-tab="overview">${t("概览","Overview")}</button>
          <button type="button" role="tab" id="tab-timeline" aria-controls="timeline" aria-selected="false" tabindex="-1" data-tab="timeline">${t("授权时间线","Authorization history")}</button>
          <button type="button" role="tab" id="tab-ledger" aria-controls="ledger" aria-selected="false" tabindex="-1" data-tab="ledger">${t("所有交易","All transactions")}</button>
          <button type="button" role="tab" id="tab-scope" aria-controls="scope" aria-selected="false" tabindex="-1" data-tab="scope">${t("范围与验证","Verification")}</button>
        </div>
        <a class="pdf-link" href="${esc(pdfFile)}" target="_blank" rel="noopener">${t("查看 PDF ↗","Open PDF ↗")}</a>
      </nav>

      <section id="overview" role="tabpanel" aria-labelledby="tab-overview">
        ${renderBreakdownTable(t, rows, isGuardian)}
        ${renderScoreSection(t, p, false, model.scoring.policy)}
        ${renderControlSection(t, p.control, isGuardian)}
        ${renderIdentitySection(t, p.identity)}
      </section>

      <section id="timeline" role="tabpanel" aria-labelledby="tab-timeline" hidden>
        <h2>${t("授权时间线","Authorization history")}</h2>
        <p class="note">${t("按时间列出授权变更，记录无法确认操作是否自动执行。","Changes appear in chronological order. Authorization alone does not establish who operated the address.")}</p>
        ${renderTimelineItems(t, timeline, p.name)}
      </section>

      <section id="ledger" role="tabpanel" aria-labelledby="tab-ledger" hidden>
        <h2>${t("所有交易","All transactions")}</h2>
        <div class="tools">
          <input id="search" type="search" aria-label="${t("搜索交易","Search transactions")}" placeholder="${t("搜索编号、哈希、地址或结果","Search ID, hash, address or outcome")}">
          <select id="filter-result" aria-label="${t("按业务结果筛选","Filter by outcome")}">
            <option value="">${t("全部结果","All outcomes")}</option>
            <option value="成功">${t("成功","Successful")}</option>
            <option value="拒绝">${t("拦截","Blocked")}</option>
            <option value="失败">${t("失败","Failed")}</option>
            <option value="待核">${t("待确认","Pending")}</option>
            <option value="不计分">${t("不计分","Excluded")}</option>
          </select>
          <select id="filter-chain" aria-label="${t("按链上状态筛选","Filter by chain status")}">
            <option value="">${t("全部链上状态","All chain statuses")}</option>
            <option value="成功">${t("链上成功","Chain OK")}</option>
            <option value="失败">${t("链上失败","Chain failed")}</option>
            <option value="待核">${t("链上待确认","Chain pending")}</option>
          </select>
          <select id="filter-action" aria-label="${t("按操作类型筛选","Filter by action")}">
            <option value="">${t("全部操作","All actions")}</option>
            ${actionOptions}
          </select>
          <button id="reset" type="button">${t("清空","Reset")}</button>
        </div>
        <p id="count" class="note" role="status" aria-live="polite"></p>
        <div id="list"></div>
      </section>

      <section id="scope" role="tabpanel" aria-labelledby="tab-scope" hidden>
        <!--SIGNATURE_PANEL-->
        <h2>${t("范围与验证说明","Scope and verification")}</h2>
        <div class="card">
          ${line(t("观察范围","Scope"), p.scope || '—')}
          ${line(t("数据截至","As of"), utc(p.cutoff))}
          ${line(t("网络环境","Network"), networkLabel)}
          <p class="note">${t("仅包含截至上述时间可确认的公开交易和回执。","This report covers public transactions and confirmed receipts through the stated date.")}</p>
        </div>
        <details class="tech-details">
          <summary>${t("报告信息","Report information")}</summary>
          <div class="tech-body">
            ${line(t("报告编号","Report ID"), reportId || '—')}
            ${line(t("修订版本","Revision"), String(model?.revision ?? '—'))}
            ${line(t("截至高度","Last block"), model?.throughHeight !== undefined ? n(model.throughHeight) : '—')}
            ${line(t("签发地址","Issuer"), model?.issuer || '—')}
            ${line(t("报告用途","Edition"), edition)}
            <div class="tech-actions">
              <button id="export-protocol-json" type="button">${t("导出原始数据 ↓","Download source data (JSON) ↓")}</button>
            </div>
          </div>
        </details>
      </section>
    </main>
    <footer>
      <span>${esc([reportId, p.name || 'Protocol', networkLabel, edition].filter(Boolean).join(' · '))}</span>
      <span>${t("离线副本","Offline copy")}</span>
    </footer>
    <script id="protocol-data" type="application/json">${safeJson(payload)}</script>
    <script id="display-rows" type="application/json">${safeJson(rows.map(({proof,...r})=>r))}</script>
    <script>${interactive}</script>
  </body></html>`;
}
