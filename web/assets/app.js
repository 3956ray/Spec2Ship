/*
 * Spec2Ship · Risk Passport Interactive Controller
 * Clean 3-view architecture (Overview / Evidence Ledger / Institutional Decision)
 * + Linear-style ⌘K Command Palette + Slide-Over Inspector Drawer + 3D Passport Artifact
 */
(function () {
  'use strict';

  const DATA = window.__SPEC2SHIP_DATA__;
  const FX = window.Spec2ShipFX;
  if (!DATA || !FX) return;

  // ==================== Dictionaries ====================
  const ACTION_META = {
    payment_sent: { label: '主动付款', icon: '↗', tone: 'active', tag: 'tag-emerald' },
    payment_received: { label: '被动收款', icon: '↙', tone: 'passive', tag: 'tag-amber' },
    kyc_approval: { label: 'KYC 批量审批', icon: '◆', tone: 'active', tag: 'tag-emerald' },
    sbt_creation: { label: 'SBT 批量创建', icon: '◆', tone: 'active', tag: 'tag-emerald' },
    kyc_update: { label: 'KYC 状态更新', icon: '◆', tone: 'active', tag: 'tag-emerald' },
    reward_withdrawal: { label: '提取委托奖励', icon: '◇', tone: 'active', tag: 'tag-emerald' },
    fixed_deposit: { label: '质押定期存入', icon: '◇', tone: 'active', tag: 'tag-emerald' },
    rollapp_state_submission: { label: 'Rollapp 状态提交', icon: '◷', tone: 'pending', tag: 'tag-crimson' },
  };

  const ROLE_FIELD_LABEL = {
    from_address: '付款方 from_address',
    to_address: '收款方 to_address',
    issuer: '发行方 issuer',
    delegator_address: '委托人 delegator_address',
    account: '质押账户 account',
    creator: '状态提交者 creator',
  };

  const STATUS_CN = {
    unverified: '未核实',
    unrated: '待评',
    not_assessed: '未评估',
  };

  // ==================== Helpers ====================
  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shortAddr(addr) {
    if (!addr || addr.length <= 16) return addr || '';
    return addr.slice(0, 8) + '…' + addr.slice(-5);
  }

  function shortHash(hash) {
    if (!hash || hash.length <= 16) return hash || '';
    return hash.slice(0, 8) + '…' + hash.slice(-6);
  }

  function fmtInt(n) {
    return Number(n).toLocaleString('zh-CN');
  }

  function formatUmecShort(raw) {
    try {
      const bi = BigInt(raw);
      const whole = bi / 1000000n;
      const frac = (bi % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
      return `${whole.toString()}${frac ? '.' + frac : ''} MEC`;
    } catch {
      return `${raw} umec`;
    }
  }

  function formatUmecFull(raw) {
    try {
      const bi = BigInt(raw);
      const whole = bi / 1000000n;
      const frac = (bi % 1000000n).toString().padStart(6, '0');
      return `${whole.toString()}.${frac} MEC（${Number(raw).toLocaleString('en-US')} umec）`;
    } catch {
      return `${raw} umec`;
    }
  }

  function formatBjtTime(isoStr) {
    if (!isoStr) return '—';
    const ms = Date.parse(isoStr);
    if (Number.isNaN(ms)) return isoStr;
    const d = new Date(ms + 8 * 3600 * 1000);
    const p = (v) => String(v).padStart(2, '0');
    return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
  }

  function canonicalJson(entry) {
    return JSON.stringify(entry.canonicalPassport, null, 2) + '\n';
  }

  // ==================== State ====================
  const state = {
    activeProfile: DATA.passports[0].profile,
    activeView: 'overview',
    unknownQuery: null,
    activeFilter: 'all',
    isFlipped: false,
    checkedSteps: new Set(),
    drawerCopyText: '',
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    brandHomeBtn: $('brandHomeBtn'),
    viewNav: $('viewNav'),
    viewNavIndicator: $('viewNavIndicator'),
    navEvidenceCount: $('navEvidenceCount'),
    openPaletteBtn: $('openPaletteBtn'),
    soundToggleBtn: $('soundToggleBtn'),
    exportHeaderBtn: $('exportHeaderBtn'),
    sampleRail: $('sampleRail'),
    openProvenanceBtn: $('openProvenanceBtn'),
    emptyState: $('emptyState'),
    emptyQueryVal: $('emptyQueryVal'),
    emptyRecoveryLinks: $('emptyRecoveryLinks'),
    viewOverview: $('view-overview'),
    viewEvidence: $('view-evidence'),
    viewDecision: $('view-decision'),
    overviewEyebrow: $('overviewEyebrow'),
    overviewVerdict: $('overviewVerdict'),
    figMatched: $('figMatched'),
    figMatchedNote: $('figMatchedNote'),
    figActive: $('figActive'),
    figActiveLabel: $('figActiveLabel'),
    figActiveNote: $('figActiveNote'),
    figPassive: $('figPassive'),
    figPassiveNote: $('figPassiveNote'),
    splitBarTitle: $('splitBarTitle'),
    splitBarRatio: $('splitBarRatio'),
    splitActive: $('splitActive'),
    splitPassive: $('splitPassive'),
    statusStrip: $('statusStrip'),
    artifactWrap: $('artifactWrap'),
    artifact3d: $('artifact3d'),
    artifactFront: $('artifactFront'),
    flipBackBtn: $('flipBackBtn'),
    flipFrontBtn: $('flipFrontBtn'),
    cardTag: $('cardTag'),
    cardAddr: $('cardAddr'),
    cardRolePills: $('cardRolePills'),
    cardWindow: $('cardWindow'),
    cardDigest: $('cardDigest'),
    backAgent: $('backAgent'),
    backFulfill: $('backFulfill'),
    exportBackBtn: $('exportBackBtn'),
    copyDigestBtn: $('copyDigestBtn'),
    openRawPassportBtn: $('openRawPassportBtn'),
    jumpEvidenceTitle: $('jumpEvidenceTitle'),
    jumpEvidenceDesc: $('jumpEvidenceDesc'),
    evidenceTitle: $('evidenceTitle'),
    evidenceSub: $('evidenceSub'),
    evidenceFilters: $('evidenceFilters'),
    ledgerList: $('ledgerList'),
    engineStripText: $('engineStripText'),
    exportDecisionBtn: $('exportDecisionBtn'),
    checklistBadge: $('checklistBadge'),
    nextStepsList: $('nextStepsList'),
    gapsBadge: $('gapsBadge'),
    gapsList: $('gapsList'),
    scopeText: $('scopeText'),
    scopeGrid: $('scopeGrid'),
    meIdNotice: $('meIdNotice'),
    meIdRules: $('meIdRules'),
    jsonDropzone: $('jsonDropzone'),
    pickJsonBtn: $('pickJsonBtn'),
    simValidBtn: $('simValidBtn'),
    simTamperBtn: $('simTamperBtn'),
    hiddenFileInput: $('hiddenFileInput'),
    verifyBanner: $('verifyBanner'),
    drawerBackdrop: $('drawerBackdrop'),
    drawerPanel: $('drawerPanel'),
    drawerTitle: $('drawerTitle'),
    drawerBody: $('drawerBody'),
    drawerFoot: $('drawerFoot'),
    closeDrawerBtn: $('closeDrawerBtn'),
    paletteBackdrop: $('paletteBackdrop'),
    paletteForm: $('paletteForm'),
    paletteInput: $('paletteInput'),
    paletteResults: $('paletteResults'),
    paletteUnknownBtn: $('paletteUnknownBtn'),
    hoverCard: $('hoverCard'),
    hoverCardK: $('hoverCardK'),
    hoverCardV: $('hoverCardV'),
    hoverCardMeta: $('hoverCardMeta'),
    toast: $('toast'),
  };

  function getEntry() {
    return DATA.passports.find((p) => p.profile === state.activeProfile) || DATA.passports[0];
  }

  // ==================== Toast & Clipboard ====================
  let toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-show'), 2300);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          FX.playCue('tick');
          toast(`已复制${label}`);
        })
        .catch(() => fallbackCopy(text, label));
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      FX.playCue('tick');
      toast(`已复制${label}`);
    } catch {
      toast('复制失败，请手动复制');
    }
    document.body.removeChild(ta);
  }

  // ==================== Animated Segmented Nav Indicator ====================
  function positionNavIndicator() {
    const activeTab = el.viewNav.querySelector(`.view-tab[data-view="${state.activeView}"]`);
    if (!activeTab) return;
    el.viewNavIndicator.style.width = `${activeTab.offsetWidth}px`;
    el.viewNavIndicator.style.transform = `translateX(${activeTab.offsetLeft - 3}px)`;
  }

  function switchView(view, shouldScroll) {
    state.activeView = view;
    state.unknownQuery = null;
    FX.playCue('tick');

    const tabs = el.viewNav.querySelectorAll('.view-tab');
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === view)));
    positionNavIndicator();

    const panels = {
      overview: el.viewOverview,
      evidence: el.viewEvidence,
      decision: el.viewDecision,
    };
    el.emptyState.hidden = true;
    Object.entries(panels).forEach(([k, panel]) => {
      const show = k === view;
      panel.hidden = !show;
      if (show) {
        // Restart clean CSS enter animation
        panel.style.animation = 'none';
        void panel.offsetWidth;
        panel.style.animation = '';
      }
    });

    if (shouldScroll) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  // ==================== Export Current Report JSON ====================
  function exportReport() {
    if (state.unknownQuery) {
      FX.playCue('fail');
      toast('样本外地址无实测报告可导出');
      return;
    }
    const entry = getEntry();
    const raw = canonicalJson(entry);
    const filename = `risk-passport-${entry.profile}-${entry.canonicalPassport.address.slice(0, 12)}-${DATA.window.fromHeight}-${DATA.window.throughHeight}.json`;
    const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    FX.playCue('pass');
    toast(`已导出 ${filename}`);
  }

  // ==================== Render Views ====================
  function renderSampleRail() {
    el.sampleRail.innerHTML = DATA.passports
      .map((p) => {
        const selected = !state.unknownQuery && p.profile === state.activeProfile;
        return `
          <button
            type="button"
            class="sample-pill"
            role="tab"
            aria-selected="${selected}"
            data-profile="${p.profile}"
          >
            <span>${esc(p.meta.shortLabel.replace('样本', ''))}</span>
            <span class="sample-pill-code">${esc(p.canonicalPassport.address.slice(-5))}</span>
          </button>
        `;
      })
      .join('');

    el.emptyRecoveryLinks.innerHTML = DATA.passports
      .map(
        (p) => `
        <button type="button" class="btn" data-recover-profile="${p.profile}">
          ${esc(p.meta.shortLabel)} · <span class="mono">${esc(shortAddr(p.canonicalPassport.address))}</span>
        </button>
      `
      )
      .join('');
  }

  function renderOverview(entry) {
    const raw = entry.canonicalPassport;
    const rc = entry.roleCounters;
    const totalMsgs = rc.confirmedMessages + rc.failedMessages + rc.unknownMessages;

    el.navEvidenceCount.textContent = String(raw.distinctMatchedTx);
    el.overviewEyebrow.textContent = `授权 Agent B 前第一问 · ${raw.chain.toUpperCase()} · ${entry.meta.shortLabel}`;
    el.overviewVerdict.textContent = entry.meta.oneLineVerdict;

    // Animated minimalist typographic figures
    FX.animateCount(el.figMatched, raw.distinctMatchedTx, ' 笔');
    el.figMatchedNote.textContent = `${totalMsgs} 条确认消息`;

    const isTransferProfile = entry.profile === 'pay' || entry.profile === 'receive';
    el.figActiveLabel.textContent = isTransferProfile ? '主动付款' : '主动模块操作';
    FX.animateCount(el.figActive, isTransferProfile ? rc.paymentSentTx : rc.activeTx, ' 笔');
    el.figActiveNote.textContent =
      entry.profile === 'pay'
        ? '2/2 链上已到账'
        : entry.profile === 'receive'
        ? '零次可评 · 非失败'
        : '付款样本为 0';

    FX.animateCount(el.figPassive, rc.paymentReceivedTx, ' 笔');
    el.figPassiveNote.textContent =
      rc.paymentReceivedTx > 0 ? 'passive · 不计代付能力' : '本窗口无被动收款';

    // Proportion hairline bar
    const totalTx = Math.max(1, rc.activeTx + rc.passiveTx);
    const activePct = Math.round((rc.activeTx / totalTx) * 100);
    const passivePct = 100 - activePct;
    el.splitBarTitle.textContent = isTransferProfile
      ? '主动付款 vs 被动收款占比'
      : '主动模块操作 vs 被动涉及占比';
    el.splitBarRatio.textContent = `主动 ${activePct}% · 被动 ${passivePct}%`;
    el.splitActive.style.width = `${activePct}%`;
    el.splitPassive.style.width = `${passivePct}%`;

    // Quiet inline status dots (Agent identity + fulfillment + credit + security)
    el.statusStrip.innerHTML = `
      <span class="status-item"><span class="s-dot"></span>Agent 身份：<strong>${esc(STATUS_CN[raw.agentIdentity] || raw.agentIdentity)}</strong></span>
      <span class="status-item"><span class="s-dot"></span>客户履约：<strong>${esc(STATUS_CN[raw.customerFulfillment] || raw.customerFulfillment)}</strong></span>
      <span class="status-item"><span class="s-dot neutral"></span>信用：${esc(STATUS_CN[raw.credit] || raw.credit)}</span>
      <span class="status-item"><span class="s-dot neutral"></span>安全：${esc(STATUS_CN[raw.securityAssessment] || raw.securityAssessment)}</span>
    `;

    // 3D Passport Artifact
    const isPurePassive = rc.activeTx === 0 && rc.passiveTx > 0;
    el.cardTag.textContent = `${entry.meta.shortLabel} · ${entry.meta.roleTag}`;
    el.cardTag.className = `artifact-tag${isPurePassive ? ' is-passive' : ''}`;
    el.cardAddr.textContent = raw.address;
    el.cardRolePills.innerHTML = Object.entries(rc.byRoleField)
      .map(
        ([field, count]) =>
          `<span class="artifact-role-pill">${esc(ROLE_FIELD_LABEL[field] || field)} · ${count}</span>`
      )
      .join('');
    el.cardWindow.textContent = `${raw.chain} · ${fmtInt(raw.fromHeight)}–${fmtInt(raw.throughHeight)}`;

    el.cardDigest.textContent = FX.sha256Text(canonicalJson(entry));
    el.backAgent.textContent = `${STATUS_CN[raw.agentIdentity]} (${raw.agentIdentity})`;
    el.backFulfill.textContent = `${STATUS_CN[raw.customerFulfillment]} (${raw.customerFulfillment})`;

    // Jump Card copy
    el.jumpEvidenceTitle.textContent = `核查逐笔官方证据（${raw.distinctMatchedTx} 笔）`;
    el.jumpEvidenceDesc.textContent =
      entry.profile === 'issue'
        ? '包含 96 条批量发行消息（KYC 审批 / SBT 创建 / 更新），可点击展开全部序号。'
        : entry.profile === 'rollup'
        ? '查看 2 笔状态为 PENDING 的 Rollapp Hub 提交记录与官方浏览器原文。'
        : '打开链上台账、对手流向、回执事件与 Meta Earth 官方浏览器原文。';
  }

  function renderEvidenceView(entry) {
    const raw = entry.canonicalPassport;
    el.evidenceTitle.textContent = `${entry.meta.shortLabel} · 逐笔官方证据`;
    el.evidenceSub.textContent = `${raw.address} · 窗口 ${fmtInt(raw.fromHeight)}–${fmtInt(
      raw.throughHeight
    )}，点击任意行在右侧抽屉展开原文与批量消息。`;

    // Filter pills
    const actions = raw.activities.map((a) => a.action);
    const filters = [{ id: 'all', label: `全部（${entry.transactions.length}）` }];
    for (const act of actions) {
      const m = ACTION_META[act] || { label: act };
      const c = entry.transactions.filter((t) => t.action === act).length;
      filters.push({ id: act, label: `${m.label}（${c}）` });
    }
    el.evidenceFilters.innerHTML = filters
      .map(
        (f) => `
        <button type="button" class="f-pill" aria-pressed="${state.activeFilter === f.id}" data-filter="${esc(f.id)}">
          ${esc(f.label)}
        </button>
      `
      )
      .join('');

    // Filtered rows
    const rows =
      state.activeFilter === 'all'
        ? entry.transactions
        : entry.transactions.filter((t) => t.action === state.activeFilter);

    el.ledgerList.innerHTML = rows
      .map((tx) => {
        const meta = ACTION_META[tx.action] || { label: tx.action, icon: '•', tone: 'active', tag: 'tag-neutral' };
        const isSender = tx.roles.from_address === raw.address;
        const counterparty =
          tx.msgType === '/cosmos.bank.v1beta1.MsgSend'
            ? isSender
              ? tx.roles.to_address
              : tx.roles.from_address
            : null;
        const isBidirectional =
          entry.profile === 'pay' && counterparty === 'me15wx7g5435ckv2sczs2g93nxnulsp2ecjc04r0l';
        const isPendingRollapp =
          tx.stateEvents && tx.stateEvents.some((s) => s.status === 'PENDING');

        let amountMain = `${tx.messageCount} 条消息`;
        let amountSub = `confirmed · code ${tx.code}`;
        if (tx.amount && tx.amount[0]) {
          amountMain = `${isSender ? '-' : '+'}${formatUmecShort(tx.amount[0].amount)}`;
          amountSub = isSender ? '付款方 · paid' : '收款方 · passive';
        } else if (isPendingRollapp && tx.stateEvents[0]) {
          amountMain = `${tx.stateEvents[0].num_blocks} 块`;
          amountSub = `状态 ${tx.stateEvents[0].status}`;
        }

        const subtitle = counterparty
          ? `${isSender ? '转给' : '来自'} ${shortAddr(counterparty)} · 区块 #${fmtInt(tx.height)}`
          : tx.stateEvents && tx.stateEvents[0]
          ? `${tx.stateEvents[0].rollapp_id} · 起始高度 ${fmtInt(tx.stateEvents[0].start_height)}`
          : `${tx.msgType.split('.').pop()} · 角色 ${tx.roleFields.join(', ')}`;

        return `
          <button
            type="button"
            class="ledger-row"
            data-inspect-tx="${esc(tx.txHash)}"
          >
            <span class="dir-icon ${meta.tone}" aria-hidden="true">${meta.icon}</span>
            <div>
              <div class="ledger-main-title">
                <span>${esc(meta.label)}</span>
                ${tx.passive ? '<span class="tag tag-amber">被动收款</span>' : ''}
                ${isPendingRollapp ? '<span class="tag tag-crimson">PENDING · 终局待核</span>' : ''}
                ${isBidirectional ? '<span class="tag tag-amber">双向对手</span>' : ''}
              </div>
              <div class="ledger-main-sub">${esc(subtitle)}</div>
            </div>
            <div class="ledger-col-hash">
              <div class="ledger-hash">${esc(shortHash(tx.txHash))}</div>
              <div class="ledger-height">${esc(formatBjtTime(tx.time))} UTC+8</div>
            </div>
            <div class="ledger-col-amount">
              <div class="ledger-amount">${esc(amountMain)}</div>
              <div class="ledger-amount-sub">${esc(amountSub)}</div>
            </div>
            <span class="ledger-chevron" aria-hidden="true">›</span>
          </button>
        `;
      })
      .join('');

    el.engineStripText.textContent = entry.meta.transferEngineCheck.note;
  }

  function renderDecisionView(entry) {
    const raw = entry.canonicalPassport;

    // Next Steps Checklist
    const steps = entry.meta.nextSteps;
    const done = steps.filter((s) => state.checkedSteps.has(s.id)).length;
    el.checklistBadge.textContent = `${done} / ${steps.length} 已核`;
    el.nextStepsList.innerHTML = steps
      .map((s) => {
        const checked = state.checkedSteps.has(s.id);
        return `
          <li>
            <label class="step-item${checked ? ' is-done' : ''}">
              <input type="checkbox" data-step-id="${esc(s.id)}" ${checked ? 'checked' : ''} />
              <span>
                <span class="step-title">${esc(s.title)}</span>
                <span class="step-desc">${esc(s.detail)}</span>
              </span>
            </label>
          </li>
        `;
      })
      .join('');

    // Evidence Gaps
    el.gapsBadge.textContent = `${entry.meta.evidenceGaps.length} 项待补证`;
    el.gapsList.innerHTML = entry.meta.evidenceGaps
      .map(
        (g, i) => `
        <li class="gap-row">
          <span class="gap-idx">0${i + 1}</span>
          <span>${esc(g)}</span>
        </li>
      `
      )
      .join('');

    // Review Scope
    el.scopeText.textContent = entry.meta.scopeSummary;
    el.scopeGrid.innerHTML = `
      <div>
        <span class="scope-cell-k">主网与区块窗口</span>
        <span class="scope-cell-v mono">${esc(raw.chain)} · ${fmtInt(raw.fromHeight)}–${fmtInt(raw.throughHeight)}</span>
      </div>
      <div>
        <span class="scope-cell-k">北京时间窗口</span>
        <span class="scope-cell-v mono">12-10 10:56:19 – 11:01:26</span>
      </div>
      <div>
        <span class="scope-cell-k">窗口交易总量</span>
        <span class="scope-cell-v">${fmtInt(DATA.window.totalWindowTxs)} 笔扫描 · ${raw.distinctMatchedTx} 笔命中</span>
      </div>
      <div>
        <span class="scope-cell-k">身份聚合口径</span>
        <span class="scope-cell-v">单地址独立（未绑定 ME ID）</span>
      </div>
    `;

    // ME ID Boundary
    el.meIdNotice.textContent = DATA.meIdPolicy.strictNotice;
    el.meIdRules.innerHTML = DATA.meIdPolicy.rules
      .map(
        (r, i) => `
        <li class="gap-row">
          <span class="gap-idx">0${i + 1}</span>
          <span>${esc(r)}</span>
        </li>
      `
      )
      .join('');
  }

  function renderAll() {
    renderSampleRail();
    if (state.unknownQuery) {
      el.emptyQueryVal.textContent = state.unknownQuery;
      el.emptyState.hidden = false;
      el.viewOverview.hidden = true;
      el.viewEvidence.hidden = true;
      el.viewDecision.hidden = true;
      return;
    }

    const entry = getEntry();
    renderOverview(entry);
    renderEvidenceView(entry);
    renderDecisionView(entry);

    el.emptyState.hidden = true;
    el.viewOverview.hidden = state.activeView !== 'overview';
    el.viewEvidence.hidden = state.activeView !== 'evidence';
    el.viewDecision.hidden = state.activeView !== 'decision';
    positionNavIndicator();
  }

  // ==================== Slide-Over Drawer ====================
  function openDrawer(title, bodyHtml, footHtml) {
    el.drawerTitle.textContent = title;
    el.drawerBody.innerHTML = bodyHtml;
    el.drawerFoot.innerHTML = footHtml;
    el.drawerBackdrop.classList.add('is-open');
    el.drawerPanel.classList.add('is-open');
    el.drawerBackdrop.setAttribute('aria-hidden', 'false');
    el.drawerPanel.setAttribute('aria-hidden', 'false');
    FX.playCue('tick');
  }

  function closeDrawer() {
    el.drawerBackdrop.classList.remove('is-open');
    el.drawerPanel.classList.remove('is-open');
    el.drawerBackdrop.setAttribute('aria-hidden', 'true');
    el.drawerPanel.setAttribute('aria-hidden', 'true');
  }

  function openTransactionDrawer(txHash) {
    const entry = getEntry();
    const tx = entry.transactions.find((t) => t.txHash === txHash);
    if (!tx) return;
    const raw = entry.canonicalPassport;
    const meta = ACTION_META[tx.action] || { label: tx.action };
    const isSender = tx.roles.from_address === raw.address;
    const counterparty =
      tx.msgType === '/cosmos.bank.v1beta1.MsgSend'
        ? isSender
          ? tx.roles.to_address
          : tx.roles.from_address
        : null;
    const isBidirectional =
      entry.profile === 'pay' && counterparty === 'me15wx7g5435ckv2sczs2g93nxnulsp2ecjc04r0l';

    const rawSnippet = JSON.stringify(tx, null, 2);
    state.drawerCopyText = rawSnippet;

    const batchHtml =
      tx.messageCount > 1
        ? `
        <div>
          <div style="font-size: 12px; color: var(--ink-3); margin-bottom: 8px">
            批量消息序号（共 ${tx.messageCount} 条 · 全部 confirmed）
          </div>
          <div class="batch-chips">
            ${tx.messages
              .map(
                (m) =>
                  `<div class="batch-chip"><span>#${m.messageIndex}</span><span style="color: var(--emerald)">${esc(
                    m.result
                  )}</span></div>`
              )
              .join('')}
          </div>
        </div>
      `
        : '';

    const noteHtml = isBidirectional
      ? `<div class="verify-banner fail" style="margin:0; background: var(--amber-soft); color: #784204">
          <strong>双向资金提示：</strong>该对手地址（<span class="mono">${esc(
            shortAddr(counterparty)
          )}</span>）在本窗口内与当前地址既有出款又有回款，请核实具体业务用途与委托关系。
        </div>`
      : tx.stateEvents
      ? `<div class="verify-banner fail" style="margin:0">
          <strong>PENDING 提示：</strong>Hub 提交交易已确认，但 <span class="mono">state_update</span> 提交时状态为 <strong>PENDING</strong>，终局结果需另行核查。
        </div>`
      : '';

    const bodyHtml = `
      <div style="display:flex; flex-wrap:wrap; gap:6px">
        <span class="tag ${meta.tag || 'tag-neutral'}">${esc(meta.label)}</span>
        <span class="tag ${tx.passive ? 'tag-amber' : 'tag-neutral'}">${
      tx.passive ? '被动涉及 · passive' : '主动发起 · active'
    }</span>
        <span class="tag tag-emerald mono">code: ${tx.code} · confirmed (${tx.results.confirmed})</span>
      </div>
      ${noteHtml}
      <dl class="drawer-kv">
        <dt>交易哈希</dt>
        <dd class="mono">${esc(tx.txHash)}</dd>
        <dt>区块与时间</dt>
        <dd class="mono">#${fmtInt(tx.height)} · ${esc(formatBjtTime(tx.time))} UTC+8</dd>
        <dt>消息类型</dt>
        <dd class="mono">${esc(tx.msgType)}</dd>
        <dt>承担角色</dt>
        <dd>${esc(tx.roleFields.map((f) => ROLE_FIELD_LABEL[f] || f).join('、'))}</dd>
        ${
          tx.amount && tx.amount[0]
            ? `<dt>金额</dt><dd class="mono">${esc(formatUmecFull(tx.amount[0].amount))}</dd>`
            : ''
        }
        ${counterparty ? `<dt>交易对手</dt><dd class="mono">${esc(counterparty)}</dd>` : ''}
        <dt>链上事件</dt>
        <dd style="display:flex; flex-wrap:wrap; gap:4px">${tx.events
          .map((ev) => `<span class="tag tag-neutral mono">${esc(ev)}</span>`)
          .join('')}</dd>
      </dl>
      ${batchHtml}
      <div>
        <div style="font-size: 12px; color: var(--ink-3); margin-bottom: 6px">原始结构化记录（样本.json）</div>
        <pre class="code-block">${esc(rawSnippet)}</pre>
      </div>
    `;

    const footHtml = `
      <button type="button" class="btn" id="drawerCopyJsonBtn">复制原始 JSON</button>
      <a class="btn btn-dark" href="${esc(tx.explorerUrl)}" target="_blank" rel="noreferrer">在官方浏览器打开 ↗</a>
    `;

    openDrawer(`${meta.label} · 区块 #${fmtInt(tx.height)}`, bodyHtml, footHtml);
    const copyBtn = document.getElementById('drawerCopyJsonBtn');
    if (copyBtn) copyBtn.onclick = () => copyText(state.drawerCopyText, '交易原始 JSON');
  }

  function openProvenanceDrawer() {
    const bodyHtml = `
      <dl class="drawer-kv">
        <dt>主网快照</dt>
        <dd class="mono">${esc(DATA.window.chain)} · 区块 ${fmtInt(DATA.window.fromHeight)}–${fmtInt(
      DATA.window.throughHeight
    )}（60 块 / 110 笔交易）</dd>
        <dt>命中规模</dt>
        <dd>5 个独立地址 · ${DATA.window.distinctMatchedTxs} 笔不同交易 · ${DATA.window.totalMatchedMessages} 条消息</dd>
        <dt>数据文件</dt>
        <dd class="mono">Risk-Passport-研究/ME主网五地址测试/五份Passport.json<br/>Risk-Passport-研究/ME主网五地址测试/样本.json</dd>
        <dt>视觉来源</dt>
        <dd>${esc(DATA.provenance.visualSource)}</dd>
        <dt>ME ID 政策</dt>
        <dd>${esc(DATA.meIdPolicy.strictNotice)}</dd>
      </dl>
    `;
    const footHtml = `
      <a class="btn" href="${esc(DATA.provenance.officialNodeConfigUrl)}" target="_blank" rel="noreferrer">查看官方节点配置 ↗</a>
      <button type="button" class="btn btn-dark" id="drawerCloseOkBtn">知道了</button>
    `;
    openDrawer('数据与视觉来源说明', bodyHtml, footHtml);
    const okBtn = document.getElementById('drawerCloseOkBtn');
    if (okBtn) okBtn.onclick = closeDrawer;
  }

  function openRawPassportDrawer() {
    const entry = getEntry();
    const text = canonicalJson(entry);
    state.drawerCopyText = text;
    const bodyHtml = `
      <p style="margin:0; font-size:13px; color:var(--ink-2)">
        以下内容与 <code class="mono">五份Passport.json</code> 中该地址的机读条目逐字段一致，SHA-256 为
        <code class="mono">${esc(FX.sha256Text(text))}</code>。
      </p>
      <pre class="code-block">${esc(text)}</pre>
    `;
    const footHtml = `
      <button type="button" class="btn" id="drawerCopyRawBtn">复制 JSON</button>
      <button type="button" class="btn btn-dark" id="drawerExportRawBtn">下载 JSON 文件</button>
    `;
    openDrawer(`${entry.meta.shortLabel} · 标准机读 Passport`, bodyHtml, footHtml);
    const cBtn = document.getElementById('drawerCopyRawBtn');
    if (cBtn) cBtn.onclick = () => copyText(text, '标准 Passport JSON');
    const eBtn = document.getElementById('drawerExportRawBtn');
    if (eBtn) eBtn.onclick = exportReport;
  }

  // ==================== ⌘K Command Palette & Search ====================
  function openPalette() {
    el.paletteBackdrop.classList.add('is-open');
    el.paletteBackdrop.setAttribute('aria-hidden', 'false');
    el.paletteInput.value = '';
    renderPaletteResults('');
    setTimeout(() => el.paletteInput.focus(), 40);
    FX.playCue('tick');
  }

  function closePalette() {
    el.paletteBackdrop.classList.remove('is-open');
    el.paletteBackdrop.setAttribute('aria-hidden', 'true');
  }

  function matchPassports(query) {
    const q = query.trim().toLowerCase();
    if (!q) return DATA.passports;
    const kws = {
      pay: ['付款', '支付', '转出', 'pay', 'send'],
      receive: ['收款', '收到', '被动', 'receive'],
      issue: ['身份', '发行', 'kyc', 'sbt', 'issue'],
      stake: ['质押', '提奖', '定存', 'stake'],
      rollup: ['rollup', 'rollapp', '状态', 'pending', 'mecheckin'],
    };
    return DATA.passports.filter((p) => {
      if (p.canonicalPassport.address.toLowerCase().includes(q)) return true;
      if (p.meta.shortLabel.toLowerCase().includes(q)) return true;
      return (kws[p.profile] || []).some((k) => k.includes(q) || q.includes(k));
    });
  }

  function renderPaletteResults(query) {
    const hits = matchPassports(query);
    if (!hits.length) {
      el.paletteResults.innerHTML = `
        <div class="palette-group-label">未在 5 份实测样本中命中</div>
        <button type="button" class="palette-item is-focused" data-palette-unknown="${esc(query.trim())}">
          <div>
            <div class="palette-item-title">以未知地址查核「${esc(query.trim())}」</div>
            <div class="palette-item-sub">进入诚实空态，展示覆盖范围与下一步核验建议</div>
          </div>
          <span class="tag tag-crimson">空态 ↵</span>
        </button>
      `;
      return;
    }

    el.paletteResults.innerHTML = `
      <div class="palette-group-label">ME 主网实测样本（彼此独立 · 非同一 ME ID）</div>
      ${hits
        .map(
          (p, i) => `
          <button type="button" class="palette-item${i === 0 ? ' is-focused' : ''}" data-palette-profile="${p.profile}">
            <div>
              <div class="palette-item-title">${esc(p.meta.shortLabel)} · ${esc(p.meta.roleTag)}</div>
              <div class="palette-item-sub">${esc(p.canonicalPassport.address)}</div>
            </div>
            <span class="tag tag-neutral mono">${p.canonicalPassport.distinctMatchedTx} 笔</span>
          </button>
        `
        )
        .join('')}
    `;
  }

  function triggerUnknown(query) {
    state.unknownQuery = query;
    closePalette();
    FX.playCue('fail');
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function selectProfile(profile, updateHash) {
    state.activeProfile = profile;
    state.unknownQuery = null;
    state.activeFilter = 'all';
    if (el.verifyBanner) el.verifyBanner.hidden = true;
    FX.playCue('tick');
    if (updateHash) {
      try {
        window.history.replaceState(null, '', '#' + getEntry().canonicalPassport.address);
      } catch {
        // Ignore on file://
      }
    }
    renderAll();
  }

  // ==================== JSON Integrity Verification ====================
  function verifyJsonText(rawText, label) {
    const entry = getEntry();
    const expected = FX.sha256Text(canonicalJson(entry));
    const actual = FX.sha256Text(rawText);
    el.verifyBanner.hidden = false;

    if (actual === expected) {
      el.verifyBanner.className = 'verify-banner pass';
      el.verifyBanner.innerHTML = `
        <strong>验真通过 · 逐字节一致</strong>（${esc(label)}）<br/>
        <span class="mono">${esc(actual)}</span>
      `;
      FX.playCue('pass');
      return;
    }

    const other = DATA.passports.find((p) => FX.sha256Text(canonicalJson(p)) === actual);
    el.verifyBanner.className = 'verify-banner fail';
    if (other) {
      el.verifyBanner.innerHTML = `
        <strong>归属不一致</strong>（${esc(label)}）<br/>
        该文件逐字节匹配「${esc(other.meta.shortLabel)}」，与当前查看的「${esc(entry.meta.shortLabel)}」不符。
      `;
    } else {
      el.verifyBanner.innerHTML = `
        <strong>验真失败 · 文件已被改动</strong>（${esc(label)}）<br/>
        期望：<span class="mono">${esc(shortHash(expected))}</span> · 实际：<span class="mono">${esc(
        shortHash(actual)
      )}</span>
      `;
    }
    FX.playCue('fail');
  }

  function handleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => verifyJsonText(String(reader.result || ''), file.name);
    reader.readAsText(file, 'utf-8');
  }

  // ==================== Hover Preview on Ledger Rows ====================
  function showLedgerHover(rowEl) {
    const entry = getEntry();
    const tx = entry.transactions.find((t) => t.txHash === rowEl.dataset.inspectTx);
    if (!tx) return;
    el.hoverCardK.textContent = `区块 #${fmtInt(tx.height)} · 点击右侧展开完整详情`;
    el.hoverCardV.textContent = tx.txHash;
    el.hoverCardMeta.textContent = `${tx.msgType} · ${tx.messageCount} 条消息 · 事件：${tx.events
      .slice(0, 4)
      .join(', ')}`;
    const rect = rowEl.getBoundingClientRect();
    const w = Math.min(340, window.innerWidth - 24);
    const left = Math.min(Math.max(12, rect.left + 40), window.innerWidth - w - 12);
    const top = rect.bottom + 8 + 115 > window.innerHeight ? Math.max(12, rect.top - 115) : rect.bottom + 8;
    el.hoverCard.style.left = `${left}px`;
    el.hoverCard.style.top = `${top}px`;
    el.hoverCard.classList.add('is-visible');
    el.hoverCard.setAttribute('aria-hidden', 'false');
  }

  function hideLedgerHover() {
    el.hoverCard.classList.remove('is-visible');
    el.hoverCard.setAttribute('aria-hidden', 'true');
  }

  // ==================== Bind Events ====================
  function bindEvents() {
    // Segmented Nav & Jump Cards
    el.viewNav.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-view]');
      if (!tab) return;
      switchView(tab.dataset.view, true);
    });
    el.brandHomeBtn.addEventListener('click', () => switchView('overview', true));
    document.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump-view]');
      if (jump) switchView(jump.dataset.jumpView, true);
    });
    window.addEventListener('resize', positionNavIndicator);

    // 5-Sample Switcher & Recovery Buttons
    el.sampleRail.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-profile]');
      if (pill) selectProfile(pill.dataset.profile, true);
    });
    el.emptyRecoveryLinks.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-recover-profile]');
      if (btn) selectProfile(btn.dataset.recoverProfile, true);
    });

    // Sound & Export & Provenance
    el.soundToggleBtn.addEventListener('click', () => {
      const next = !FX.isSoundEnabled();
      FX.setSoundEnabled(next);
      el.soundToggleBtn.setAttribute('aria-pressed', String(next));
      toast(next ? '已开启轻触觉音效' : '已静音');
    });
    el.exportHeaderBtn.addEventListener('click', exportReport);
    el.exportBackBtn.addEventListener('click', exportReport);
    el.exportDecisionBtn.addEventListener('click', exportReport);
    el.openProvenanceBtn.addEventListener('click', openProvenanceDrawer);

    // 3D Artifact Flip & Copy & Raw View
    el.flipBackBtn.addEventListener('click', () => {
      state.isFlipped = true;
      el.artifact3d.classList.add('is-flipped');
      FX.playCue('flip');
    });
    el.flipFrontBtn.addEventListener('click', () => {
      state.isFlipped = false;
      el.artifact3d.classList.remove('is-flipped');
      FX.playCue('flip');
    });
    el.cardAddr.addEventListener('click', () => copyText(getEntry().canonicalPassport.address, '主网地址'));
    el.copyDigestBtn.addEventListener('click', () => copyText(el.cardDigest.textContent, '报告 SHA-256 指纹'));
    el.openRawPassportBtn.addEventListener('click', openRawPassportDrawer);
    FX.bindArtifactMotion(el.artifactWrap, el.artifactFront);

    // Evidence Filters & Row Inspector & Hover Preview
    el.evidenceFilters.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-filter]');
      if (!pill) return;
      state.activeFilter = pill.dataset.filter;
      FX.playCue('tick');
      renderEvidenceView(getEntry());
    });
    el.ledgerList.addEventListener('click', (e) => {
      const row = e.target.closest('[data-inspect-tx]');
      if (!row) return;
      hideLedgerHover();
      openTransactionDrawer(row.dataset.inspectTx);
    });
    el.ledgerList.addEventListener('mouseover', (e) => {
      const row = e.target.closest('[data-inspect-tx]');
      if (row && window.innerWidth > 768) showLedgerHover(row);
    });
    el.ledgerList.addEventListener('mouseout', (e) => {
      const row = e.target.closest('[data-inspect-tx]');
      if (row) hideLedgerHover();
    });

    // Next-Steps Checklist
    el.nextStepsList.addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-step-id]');
      if (!cb) return;
      if (cb.checked) {
        state.checkedSteps.add(cb.dataset.stepId);
        FX.playCue('stamp');
      } else {
        state.checkedSteps.delete(cb.dataset.stepId);
        FX.playCue('tick');
      }
      renderDecisionView(getEntry());
    });

    // Drag & Drop JSON Verifier
    el.pickJsonBtn.addEventListener('click', () => el.hiddenFileInput.click());
    el.hiddenFileInput.addEventListener('change', (e) => {
      handleFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      el.jsonDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.jsonDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      el.jsonDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.jsonDropzone.classList.remove('is-dragover');
      });
    });
    el.jsonDropzone.addEventListener('drop', (e) => {
      handleFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });
    el.simValidBtn.addEventListener('click', () => {
      verifyJsonText(canonicalJson(getEntry()), '演练：标准原件');
    });
    el.simTamperBtn.addEventListener('click', () => {
      const tampered = canonicalJson(getEntry()).replace('"unverified"', '"verified"');
      verifyJsonText(tampered, '演练：篡改 agentIdentity 1 字节');
    });

    // Drawer Controls
    el.closeDrawerBtn.addEventListener('click', closeDrawer);
    el.drawerBackdrop.addEventListener('click', closeDrawer);

    // ⌘K Command Palette Controls
    el.openPaletteBtn.addEventListener('click', openPalette);
    el.paletteBackdrop.addEventListener('click', (e) => {
      if (e.target === el.paletteBackdrop) closePalette();
    });
    el.paletteInput.addEventListener('input', () => renderPaletteResults(el.paletteInput.value));
    el.paletteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = el.paletteInput.value.trim();
      if (!q) {
        closePalette();
        return;
      }
      const hits = matchPassports(q);
      if (hits.length) {
        selectProfile(hits[0].profile, true);
        closePalette();
        toast(`已切换至 ${hits[0].meta.shortLabel}`);
      } else {
        triggerUnknown(q);
      }
    });
    el.paletteResults.addEventListener('click', (e) => {
      const profBtn = e.target.closest('[data-palette-profile]');
      if (profBtn) {
        selectProfile(profBtn.dataset.paletteProfile, true);
        closePalette();
        return;
      }
      const unkBtn = e.target.closest('[data-palette-unknown]');
      if (unkBtn) triggerUnknown(unkBtn.dataset.paletteUnknown);
    });
    el.paletteUnknownBtn.addEventListener('click', () => {
      triggerUnknown('me1unknown9sample0outofwindow4test8888888');
    });

    // Keyboard shortcuts (⌘K / Ctrl+K / Escape)
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (el.paletteBackdrop.classList.contains('is-open')) closePalette();
        else openPalette();
        return;
      }
      if (e.key === 'Escape') {
        closePalette();
        closeDrawer();
      }
    });
  }

  // ==================== Boot ====================
  function boot() {
    const hashVal = decodeURIComponent((window.location.hash || '').replace(/^#/, '')).trim();
    if (hashVal) {
      const hit = DATA.passports.find(
        (p) => p.canonicalPassport.address.toLowerCase() === hashVal.toLowerCase()
      );
      if (hit) state.activeProfile = hit.profile;
    }

    bindEvents();
    renderAll();
    requestAnimationFrame(positionNavIndicator);
  }

  boot();
})();
