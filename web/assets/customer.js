'use strict';

(function () {
  const RELEASE_BASE = 'resources/release/';

  const STATUS_META = {
    verified: { label: '已核实', cls: 'st-verified', order: 0 },
    signal: { label: '有线索', cls: 'st-signal', order: 1 },
    missing: { label: '待补证', cls: 'st-missing', order: 2 },
    conflict: { label: '有冲突', cls: 'st-conflict', order: 3 },
  };

  const CORE_CATEGORIES = [
    { id: 'funds', label: '资金收付' },
    { id: 'identity', label: '身份与授权' },
    { id: 'staking', label: '质押与治理' },
    { id: 'protocol', label: '合约与协议操作' },
  ];

  const ALL_CATEGORY_LABELS = {
    funds: '资金收付',
    identity: '身份与授权',
    staking: '质押与治理',
    protocol: '合约与协议操作',
    scope: '范围与归属',
  };

  const REPORT_KIND_LABELS = {
    mainnet: '主网核验',
    testnet: '测试网核验',
    synthetic: '合成测试',
    demo: '合成测试',
    fixture: '合成测试',
  };

  const SUBJECT_KIND_LABELS = {
    address: '链上地址',
    'me-id': 'ME ID',
    meid: 'ME ID',
    contract: '智能合约',
    agent: 'Agent',
    institution: '机构',
    tx: '链上交易',
  };

  // ==================== State ====================
  const state = {
    catalog: null,
    loadSource: 'fetch', // 'fetch' | 'snapshot'
    reportCache: new Map(),
    explicitForward: new Map(), // reportId -> Array<{ id, title?, subject? }>
    explicitReverse: new Map(), // targetId -> Set<parentId>
    activeReport: null,
    activeCategory: 'all',
    activeTab: 'claims',
    suggestions: [],
    suggestionIndex: -1,
    navSeq: 0,
    activeAbort: null,
  };

  // ==================== DOM ====================
  const $ = (id) => document.getElementById(id);
  const el = {
    brandLink: $('brandLink'),
    topVerifyLink: $('topVerifyLink'),
    catalogMetaLine: $('catalogMetaLine'),
    searchForm: $('searchForm'),
    searchInput: $('searchInput'),
    searchClearBtn: $('searchClearBtn'),
    searchSuggestions: $('searchSuggestions'),
    emptyState: $('emptyState'),
    emptyBadge: $('emptyBadge'),
    emptyTitle: $('emptyTitle'),
    emptyDesc: $('emptyDesc'),
    emptySubNote: $('emptySubNote'),
    emptyActions: $('emptyActions'),
    reportView: $('reportView'),
    syntheticBanner: $('syntheticBanner'),
    syntheticBannerText: $('syntheticBannerText'),
    syntheticBannerTag: $('syntheticBannerTag'),
    reportKindChip: $('reportKindChip'),
    reportNetworkChip: $('reportNetworkChip'),
    reportHeightChip: $('reportHeightChip'),
    reportTitle: $('reportTitle'),
    reportSummary: $('reportSummary'),
    kpiVerified: $('kpiVerified'),
    kpiSignal: $('kpiSignal'),
    kpiMissing: $('kpiMissing'),
    kpiConflict: $('kpiConflict'),
    briefVerifiedList: $('briefVerifiedList'),
    briefGapBox: $('briefGapBox'),
    briefGapTitle: $('briefGapTitle'),
    briefGapList: $('briefGapList'),
    dossierMode: $('dossierMode'),
    dossierSubjectLabel: $('dossierSubjectLabel'),
    dossierSubjectVal: $('dossierSubjectVal'),
    dossierId: $('dossierId'),
    dossierSubjectKind: $('dossierSubjectKind'),
    dossierChain: $('dossierChain'),
    dossierHeight: $('dossierHeight'),
    verifyLinkBtn: $('verifyLinkBtn'),
    exportJsonBtn: $('exportJsonBtn'),
    relatedBar: $('relatedBar'),
    relatedLabel: $('relatedLabel'),
    relatedLinks: $('relatedLinks'),
    tabClaims: $('tab-claims'),
    tabSources: $('tab-sources'),
    panelClaims: $('panel-claims'),
    panelSources: $('panel-sources'),
    categoryStrip: $('categoryStrip'),
    categoryFilters: $('categoryFilters'),
    claimsCountText: $('claimsCountText'),
    claimsList: $('claimsList'),
    scopeText: $('scopeText'),
    scopeKv: $('scopeKv'),
    sourcesList: $('sourcesList'),
    limitationsList: $('limitationsList'),
    catalogSection: $('catalogSection'),
    catalogGrid: $('catalogGrid'),
    footerDataSource: $('footerDataSource'),
    footerVerifyLink: $('footerVerifyLink'),
    toast: $('toast'),
  };

  // ==================== Utilities ====================
  function node(tag, text, cls) {
    const elNode = document.createElement(tag);
    if (text !== undefined && text !== null) elNode.textContent = String(text);
    if (cls) elNode.className = cls;
    return elNode;
  }

  function parseSubject(subject) {
    if (subject && typeof subject === 'object' && !Array.isArray(subject)) {
      const kind = String(subject.kind || '').trim();
      const value = String(subject.value ?? '').trim();
      const kindLabel = SUBJECT_KIND_LABELS[kind.toLowerCase()] || kind || '主体';
      return { kind, kindLabel, value };
    }
    const value = subject !== undefined && subject !== null ? String(subject).trim() : '';
    return { kind: '', kindLabel: '主体', value };
  }

  function formatHeight(h) {
    if (h === undefined || h === null || h === '') return '—';
    const num = Number(h);
    return Number.isFinite(num) ? num.toLocaleString('en-US') : String(h);
  }

  function formatReportKind(kind) {
    if (!kind) return '档案';
    const key = String(kind).toLowerCase();
    return REPORT_KIND_LABELS[key] || SUBJECT_KIND_LABELS[key] || String(kind);
  }

  function isSyntheticReport(item) {
    if (!item) return false;
    const kind = String(item.kind || '').toLowerCase();
    const chain = String(item.chainId || '').toLowerCase();
    return /(synthetic|demo|fixture|mock)/.test(kind) || /(synthetic|demo|fixture|31337)/.test(chain);
  }

  function isTestnetReport(item) {
    if (!item || isSyntheticReport(item)) return false;
    const kind = String(item.kind || '').toLowerCase();
    const chain = String(item.chainId || '').toLowerCase();
    return kind === 'testnet' || /400-1|testnet|beta/.test(chain);
  }

  function resolveReleaseUrl(pathStr, externalFlag) {
    const raw = String(pathStr || '').trim();
    if (!raw) return '#';
    if (externalFlag || /^(https?:|mailto:|#)/i.test(raw)) return raw;
    if (raw.startsWith('/') || raw.startsWith('./') || raw.startsWith('../') || raw.startsWith(RELEASE_BASE)) {
      return raw;
    }
    return RELEASE_BASE + raw;
  }

  function isExternalSource(src) {
    return Boolean(src && (src.external === true || /^https?:\/\//i.test(String(src.url || ''))));
  }

  function allIdentifiers(entry) {
    const list = [];
    if (entry.id) list.push(String(entry.id));
    const subj = parseSubject(entry.subject);
    if (subj.value) list.push(subj.value);
    if (Array.isArray(entry.identifiers)) {
      for (const id of entry.identifiers) {
        if (id !== undefined && id !== null && String(id).trim()) list.push(String(id).trim());
      }
    }
    return Array.from(new Set(list));
  }

  function verifyHref(reportId) {
    return reportId ? `./verify.html?report=${encodeURIComponent(reportId)}` : './verify.html';
  }

  function reportHref(reportId) {
    return `./customer.html?report=${encodeURIComponent(reportId)}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-show'), 2200);
  }

  function copyToClipboard(text, label) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast(`已复制${label}`))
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
      showToast(`已复制${label}`);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
    document.body.removeChild(ta);
  }

  // ==================== Request Sequence & Cancellation ====================
  function beginNavigation() {
    state.navSeq += 1;
    if (state.activeAbort) {
      state.activeAbort.abort();
      state.activeAbort = null;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    state.activeAbort = controller;
    return { seq: state.navSeq, signal: controller ? controller.signal : undefined };
  }

  function invalidatePendingRequests() {
    state.navSeq += 1;
    if (state.activeAbort) {
      state.activeAbort.abort();
      state.activeAbort = null;
    }
  }

  // ==================== Explicit Related Reports Index ====================
  function registerExplicitRelations(report) {
    if (!report || !report.id || !Array.isArray(report.relatedReports)) return;
    const valid = report.relatedReports.filter((item) => item && typeof item.id === 'string' && item.id.trim());
    if (!valid.length) return;
    state.explicitForward.set(report.id, valid);
    for (const rel of valid) {
      if (rel.id === report.id) continue;
      if (!state.explicitReverse.has(rel.id)) state.explicitReverse.set(rel.id, new Set());
      state.explicitReverse.get(rel.id).add(report.id);
    }
  }

  function seedExplicitRelationsFromMemory() {
    if (state.catalog && Array.isArray(state.catalog.reports)) {
      for (const entry of state.catalog.reports) {
        registerExplicitRelations(entry);
      }
    }
    const snap = getSnapshot();
    if (snap && snap.reports && typeof snap.reports === 'object') {
      for (const rep of Object.values(snap.reports)) {
        registerExplicitRelations(rep);
      }
    }
  }

  async function prefetchMeIdRelations() {
    if (!state.catalog || !Array.isArray(state.catalog.reports)) return;
    const meIdEntries = state.catalog.reports.filter((entry) => {
      const s = parseSubject(entry.subject);
      return (s.kind === 'me-id' || s.kind === 'meid') && !state.explicitForward.has(entry.id);
    });
    if (!meIdEntries.length) return;

    await Promise.allSettled(
      meIdEntries.map(async (entry) => {
        try {
          const rep = await loadReport(entry);
          registerExplicitRelations(rep);
        } catch {
          // Non-fatal background relation index
        }
      })
    );

    if (state.activeReport) {
      renderRelatedBar(state.activeReport);
    }
  }

  function getExplicitRelatedItems(report) {
    if (!report || !report.id) return [];
    const catalogById = new Map(
      (state.catalog && Array.isArray(state.catalog.reports) ? state.catalog.reports : []).map((r) => [r.id, r])
    );

    const items = [];
    const seen = new Set([report.id]);

    // 1. Direct reverse parents (explicitly listed this report in their relatedReports)
    const parents = state.explicitReverse.get(report.id);
    if (parents) {
      for (const parentId of parents) {
        if (seen.has(parentId)) continue;
        seen.add(parentId);
        const entry = catalogById.get(parentId);
        if (entry) {
          const ps = parseSubject(entry.subject);
          items.push({
            id: entry.id,
            title: entry.title || entry.id,
            roleHint: `所属 ${ps.kindLabel}`,
            subjectText: ps.value,
          });
        }
      }
    }

    // 2. Direct forward links strictly from report.relatedReports
    const forward = Array.isArray(report.relatedReports)
      ? report.relatedReports
      : state.explicitForward.get(report.id) || [];
    for (const rel of forward) {
      if (!rel || !rel.id || seen.has(rel.id)) continue;
      seen.add(rel.id);
      const entry = catalogById.get(rel.id);
      const rs = parseSubject(entry ? entry.subject : rel.subject);
      items.push({
        id: rel.id,
        title: rel.title || (entry && entry.title) || rel.id,
        roleHint: rs.kindLabel,
        subjectText: rs.value,
      });
    }

    return items;
  }

  // ==================== Data Fetching + Offline Snapshot Fallback ====================
  function getSnapshot() {
    const snap = window.PASSPORT_RELEASE;
    return snap && typeof snap === 'object' ? snap : null;
  }

  async function loadCatalog() {
    try {
      const res = await fetch(RELEASE_BASE + 'catalog.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || !Array.isArray(data.reports)) throw new Error('Invalid catalog schema');
      state.loadSource = 'fetch';
      return data;
    } catch {
      const snap = getSnapshot();
      if (snap && snap.catalog && Array.isArray(snap.catalog.reports)) {
        state.loadSource = 'snapshot';
        return snap.catalog;
      }
      return null;
    }
  }

  async function loadReport(entry, signal) {
    if (state.reportCache.has(entry.id)) {
      const cached = state.reportCache.get(entry.id);
      registerExplicitRelations(cached);
      return cached;
    }

    const snap = getSnapshot();
    const fromSnapshot = () => {
      if (snap && snap.reports && snap.reports[entry.id]) {
        return snap.reports[entry.id];
      }
      return null;
    };

    if (state.loadSource === 'fetch' && entry.file) {
      try {
        const res = await fetch(resolveReleaseUrl(entry.file, false), { cache: 'no-store', signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        state.reportCache.set(entry.id, data);
        registerExplicitRelations(data);
        return data;
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        const fallback = fromSnapshot();
        if (fallback) {
          state.reportCache.set(entry.id, fallback);
          registerExplicitRelations(fallback);
          return fallback;
        }
        throw new Error(`无法读取报告文件 ${entry.file}`);
      }
    }

    const cachedSnap = fromSnapshot();
    if (cachedSnap) {
      state.reportCache.set(entry.id, cachedSnap);
      registerExplicitRelations(cachedSnap);
      return cachedSnap;
    }

    if (entry.file) {
      const res = await fetch(resolveReleaseUrl(entry.file, false), { cache: 'no-store', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.reportCache.set(entry.id, data);
      registerExplicitRelations(data);
      return data;
    }

    throw new Error(`未找到报告 ${entry.id} 的数据来源`);
  }

  // ==================== Search & Matching ====================
  function findMatches(query) {
    if (!state.catalog || !Array.isArray(state.catalog.reports)) return [];
    const q = String(query || '').trim().toLowerCase();
    if (!q) return state.catalog.reports.slice();

    const scored = [];
    for (const entry of state.catalog.reports) {
      const subj = parseSubject(entry.subject);
      const ids = allIdentifiers(entry).map((s) => s.toLowerCase());
      const title = String(entry.title || '').toLowerCase();
      const reportKind = String(entry.kind || '').toLowerCase();
      const reportKindCn = formatReportKind(entry.kind).toLowerCase();
      const subjKind = subj.kind.toLowerCase();
      const subjKindCn = subj.kindLabel.toLowerCase();
      const chain = String(entry.chainId || '').toLowerCase();

      let score = 0;
      if (String(entry.id || '').toLowerCase() === q) score = 100;
      else if (subj.value.toLowerCase() === q) score = 95;
      else if (ids.some((x) => x === q)) score = 90;
      else if (ids.some((x) => x.startsWith(q))) score = 70;
      else if (ids.some((x) => x.includes(q))) score = 55;
      else if (title.includes(q)) score = 45;
      else if (
        reportKind.includes(q) ||
        reportKindCn.includes(q) ||
        subjKind.includes(q) ||
        subjKindCn.includes(q) ||
        chain.includes(q)
      ) {
        score = 30;
      }

      if (score > 0) scored.push({ entry, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.entry);
  }

  // ==================== Rendering ====================
  function updateVerifyLinks(reportId) {
    const href = verifyHref(reportId);
    el.topVerifyLink.href = href;
    el.verifyLinkBtn.href = href;
    el.footerVerifyLink.href = href;
  }

  function renderCatalogGrid(activeId) {
    if (!state.catalog || !state.catalog.reports.length) {
      el.catalogSection.hidden = true;
      return;
    }
    el.catalogSection.hidden = false;
    el.catalogGrid.replaceChildren();

    for (const entry of state.catalog.reports) {
      const a = node('a', undefined, 'catalog-item');
      a.href = reportHref(entry.id);
      if (entry.id === activeId) a.setAttribute('aria-current', 'page');
      a.dataset.reportId = entry.id;

      const subj = parseSubject(entry.subject);
      const synthetic = isSyntheticReport(entry);
      const testnet = isTestnetReport(entry);
      const chipText = synthetic ? '合成测试' : testnet ? '测试网' : subj.kindLabel;
      const chipCls = synthetic ? 'kind-chip is-synthetic' : testnet ? 'kind-chip' : 'kind-chip is-live';

      const top = node('div', undefined, 'catalog-item-top');
      top.append(node('span', chipText, chipCls));
      if (entry.id === state.catalog.defaultReport) {
        top.append(node('span', '默认样本', 'cat-badge'));
      }

      const title = node('span', entry.title || entry.id, 'catalog-item-title');
      const subjEl = node(
        'span',
        subj.value ? `${subj.kindLabel} · ${subj.value}` : entry.id,
        'catalog-item-subject'
      );
      const foot = node('div', undefined, 'catalog-item-foot');
      foot.append(
        node('span', entry.chainId || '—'),
        node('span', `#${formatHeight(entry.throughHeight)}`)
      );

      a.append(top, title, subjEl, foot);
      a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openReportById(entry.id, true);
      });
      el.catalogGrid.append(a);
    }
  }

  function renderUnknownState(queryText, isFatalLoadError, invalidateRequests) {
    if (invalidateRequests !== false) invalidatePendingRequests();
    state.activeReport = null;
    el.reportView.hidden = true;
    el.emptyState.hidden = false;
    updateVerifyLinks('');

    if (isFatalLoadError) {
      el.emptyBadge.textContent = '数据未就绪';
      el.emptyBadge.className = 'status-badge st-conflict';
      el.emptyTitle.textContent = '未能读取发布目录 catalog.json 或离线快照';
      el.emptyDesc.replaceChildren(
        document.createTextNode('已尝试读取 '),
        node('code', 'resources/release/catalog.json', 'empty-query'),
        document.createTextNode(' 并回退至 '),
        node('code', 'window.PASSPORT_RELEASE (assets/release-snapshot.js)', 'empty-query'),
        document.createTextNode('，两者均不可用。')
      );
      el.emptySubNote.textContent =
        '请确认已生成发布包文件，或通过本地静态服务启动后重试；本页绝不伪造样本数据。';
      el.emptyActions.replaceChildren();
      const intakeBtn = node('a', '核对新主体 ↗', 'btn btn-emerald');
      intakeBtn.href = './intake.html';
      const gw = node('a', '更多归档（lookup.html）→', 'btn');
      gw.href = './lookup.html';
      el.emptyActions.append(intakeBtn, gw);
      renderCatalogGrid(null);
      return;
    }

    el.emptyBadge.textContent = '档案未收录';
    el.emptyBadge.className = 'status-badge st-missing';
    el.emptyTitle.textContent = '当前试点档案未收录该标识';
    const qSpan = node('span', queryText, 'empty-query');
    qSpan.id = 'emptyQuery';
    el.emptyDesc.replaceChildren(
      document.createTextNode('未在当前 0.2.0 发布目录中匹配到：'),
      qSpan
    );
    el.emptySubNote.textContent =
      '本页仅展示已核实并纳入发布清单的静态档案，不对未收录地址或主体编造结论。可前往「核对新主体」采集目录外地址，或切换已收录报告。';

    el.emptyActions.replaceChildren();
    const intakeBtn = node('a', '核对新主体（采集目录外地址）↗', 'btn btn-emerald');
    intakeBtn.href = './intake.html';
    el.emptyActions.append(intakeBtn);
    if (/^me1[a-z0-9]+$/.test(queryText)) {
      const history = node('a', '查这个地址的历史行为', 'btn');
      history.href = './activity.html#' + encodeURIComponent(queryText);
      el.emptyActions.prepend(history);
    }

    if (state.catalog && state.catalog.reports.length) {
      const defEntry =
        state.catalog.reports.find((r) => r.id === state.catalog.defaultReport) || state.catalog.reports[0];
      if (defEntry) {
        const backBtn = node('button', `返回默认报告：${defEntry.title}`, 'btn btn-primary');
        backBtn.type = 'button';
        backBtn.addEventListener('click', () => {
          el.searchInput.value = '';
          el.searchClearBtn.hidden = true;
          openReportById(defEntry.id, true);
        });
        el.emptyActions.append(backBtn);
      }
    }

    const gwLink = node('a', '更多归档（lookup.html）→', 'btn');
    gwLink.href = `./lookup.html?q=${encodeURIComponent(queryText)}`;
    el.emptyActions.append(gwLink);

    document.title = '档案未收录 · Spec2Ship 0.2.0';
    renderCatalogGrid(null);
  }

  function renderRelatedBar(report) {
    const related = getExplicitRelatedItems(report);
    if (!related.length) {
      el.relatedBar.hidden = true;
      el.relatedLinks.replaceChildren();
      return;
    }

    el.relatedBar.hidden = false;
    el.relatedLabel.textContent = `关联登记报告（${related.length} 份）`;
    el.relatedLinks.replaceChildren();

    for (const item of related) {
      const a = node('a', undefined, 'related-pill');
      a.href = reportHref(item.id);
      a.dataset.relatedId = item.id;
      a.append(
        node('span', item.roleHint),
        node('span', '·'),
        node('span', item.title)
      );
      if (item.subjectText) {
        a.title = `${item.title} (${item.subjectText})`;
      }
      a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openReportById(item.id, true);
      });
      el.relatedLinks.append(a);
    }
  }

  function refundTagDetails(report, action) {
    const details = node('details', undefined, 'refund-tag-details');
    details.append(node('summary', '查看交易标签与角色'));
    const fields = node('dl');
    for (const [label, value] of [
      ['ME Explorer 标题', '返還糖果'],
      ['Passport 分类', '资金收付 › 合约退款'],
      ['调用者', action.operator],
      ['付款合约', action.payer],
      ['实际收款者', action.recipient],
      ['客户履约', '待核。缺少已接受的委托指令，本笔只确认退款到账。'],
    ]) {
      fields.append(node('dt', label), node('dd', value));
    }
    const dictionary = node('a', '官方标题字典 ↗', 'ev-link');
    dictionary.href = 'https://explorer.mec.me/static/js/index.DFyvBbGl.js';
    dictionary.target = '_blank';
    dictionary.rel = 'noopener noreferrer';
    const copy = node('button', '复制纠错模板', 'btn btn-sm');
    copy.type = 'button';
    copy.addEventListener('click', () => copyToClipboard([
      'Risk Passport 交易标签复核',
      '报告 ' + report.id,
      '链 / 交易 / 消息序号 ' + action.id,
      '规则版本 ' + report.ruleVersion,
      '官方标签 REFUND_CANDY（返還糖果），Passport 标签 ' + action.action,
      '有异议的项目（动作、角色或结果）：',
      '建议更正及证据：',
    ].join('\n'), '纠错模板'));
    const tools = node('div', undefined, 'claim-evidence-list');
    tools.append(dictionary, copy);
    details.append(fields, tools);
    return details;
  }

  function renderCategoryOverviewAndClaims(report) {
    const claims = Array.isArray(report.claims) ? report.claims : [];
    const sourcesById = new Map();
    for (const s of Array.isArray(report.sources) ? report.sources : []) {
      if (s && s.id) sourcesById.set(String(s.id), s);
    }

    // 4 core behavior category cards
    el.categoryStrip.replaceChildren();
    for (const cat of CORE_CATEGORIES) {
      const catClaims = claims.filter((c) => c.category === cat.id);
      const card = node('button', undefined, 'cat-card');
      card.type = 'button';
      card.setAttribute('aria-pressed', String(state.activeCategory === cat.id));

      const head = node('div', undefined, 'cat-card-head');
      head.append(
        node('span', cat.label, 'cat-card-name'),
        node('span', `${catClaims.length} 项判断`, 'cat-card-count')
      );

      const badges = node('div', undefined, 'cat-card-badges');
      if (!catClaims.length) {
        badges.append(node('span', '本报告未命中判断', 'cat-empty-note'));
      } else {
        const counts = { verified: 0, signal: 0, missing: 0, conflict: 0 };
        for (const c of catClaims) {
          if (Object.hasOwn(counts, c.status)) counts[c.status] += 1;
        }
        for (const [st, cnt] of Object.entries(counts)) {
          if (cnt > 0) {
            badges.append(node('span', `${STATUS_META[st].label} ${cnt}`, `status-badge ${STATUS_META[st].cls}`));
          }
        }
      }

      card.append(head, badges);
      card.addEventListener('click', () => {
        state.activeCategory = state.activeCategory === cat.id ? 'all' : cat.id;
        renderCategoryOverviewAndClaims(report);
      });
      el.categoryStrip.append(card);
    }

    // Filter chips
    const presentCats = new Set(claims.map((c) => c.category).filter(Boolean));
    const chipOrder = ['all', 'funds', 'identity', 'staking', 'protocol'];
    if (presentCats.has('scope')) chipOrder.push('scope');
    for (const extra of presentCats) {
      if (!chipOrder.includes(extra)) chipOrder.push(extra);
    }

    el.categoryFilters.replaceChildren();
    for (const catId of chipOrder) {
      const count = catId === 'all' ? claims.length : claims.filter((c) => c.category === catId).length;
      const label = catId === 'all' ? `全部判断 (${count})` : `${ALL_CATEGORY_LABELS[catId] || catId} (${count})`;
      const btn = node('button', label, 'filter-chip');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(state.activeCategory === catId));
      btn.addEventListener('click', () => {
        state.activeCategory = catId;
        renderCategoryOverviewAndClaims(report);
      });
      el.categoryFilters.append(btn);
    }

    // Claims list
    const filtered =
      state.activeCategory === 'all' ? claims : claims.filter((c) => c.category === state.activeCategory);
    el.claimsCountText.textContent = `显示 ${filtered.length} / ${claims.length} 项判断`;

    el.claimsList.replaceChildren();
    if (!filtered.length) {
      el.claimsList.append(
        node(
          'div',
          state.activeCategory === 'all'
            ? '本报告未包含判断条目。'
            : `「${ALL_CATEGORY_LABELS[state.activeCategory] || state.activeCategory}」分类在本报告中未命中判断条目。`,
          'claims-empty'
        )
      );
      return;
    }

    for (const claim of filtered) {
      const row = node('article', undefined, 'claim-row');
      const stMeta = STATUS_META[claim.status] || { label: String(claim.status || '有线索'), cls: 'st-signal' };
      const catLabel = ALL_CATEGORY_LABELS[claim.category] || String(claim.category || '未分类');

      const left = node('div', undefined, 'claim-head-col');
      const tags = node('div', undefined, 'claim-meta-tags');
      tags.append(
        node('span', stMeta.label, `status-badge ${stMeta.cls}`),
        node('span', catLabel, 'cat-badge')
      );
      const labelEl = node('h3', claim.label || '未命名判断', 'claim-label');
      const outcomeLine = node('div', undefined, 'claim-outcome-line');
      outcomeLine.append(
        node('span', '业务结果', 'claim-outcome-k'),
        node('span', claim.outcome || '—', 'claim-outcome-v')
      );
      left.append(tags, labelEl, outcomeLine);

      const right = node('div');
      right.append(node('p', claim.detail || '', 'claim-detail'));

      const evList = Array.isArray(claim.evidence) ? claim.evidence : [];
      if (evList.length) {
        const evWrap = node('div', undefined, 'claim-evidence-list');
        for (const evRef of evList) {
          const refStr = String(evRef || '').trim();
          if (!refStr) continue;
          const matchedSource = sourcesById.get(refStr);
          if (matchedSource && matchedSource.url) {
            const ext = isExternalSource(matchedSource);
            const a = node('a', `${matchedSource.label || matchedSource.id}${ext ? ' ↗' : ''}`, 'ev-link');
            a.href = resolveReleaseUrl(matchedSource.url, matchedSource.external);
            a.title = `来源 ID: ${matchedSource.id}`;
            if (ext) {
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
            }
            evWrap.append(a);
          } else if (/^https?:\/\//i.test(refStr)) {
            const a = node('a', `${refStr} ↗`, 'ev-link mono');
            a.href = refStr;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            evWrap.append(a);
          } else {
            evWrap.append(node('span', refStr, 'ev-text'));
          }
        }
        right.append(evWrap);
      }

      if (report.id === 'mainnet-refund' && claim.status === 'verified' && evList.includes('transaction')) {
        const refund = report.actions?.find(action => action.action === 'contract_refund');
        if (refund) right.append(refundTagDetails(report, refund));
      }
      row.append(left, right);
      el.claimsList.append(row);
    }
  }

  function renderScopeAndSources(report) {
    if (typeof report.scope === 'string') {
      el.scopeText.textContent = report.scope || '未提供范围说明。';
    } else if (report.scope && typeof report.scope === 'object') {
      el.scopeText.textContent = JSON.stringify(report.scope, null, 2);
    } else {
      el.scopeText.textContent = '未提供范围说明。';
    }

    const subj = parseSubject(report.subject);
    el.scopeKv.replaceChildren();
    const ids = allIdentifiers(report);
    const kvPairs = [
      ['报告编号', report.id || '—', true],
      ['档案类别', formatReportKind(report.kind), false],
      ['主体类型', subj.kindLabel + (subj.kind ? ` (${subj.kind})` : ''), false],
      ['主体标识', subj.value || '—', true],
      ['观测网络', report.chainId || '—', true],
      ['截止区块高度', formatHeight(report.throughHeight), true],
      ['可检索标识', ids.length ? ids.join(' · ') : '—', true],
    ];
    for (const [k, v, isMono] of kvPairs) {
      const wrap = node('div');
      wrap.append(node('dt', k), node('dd', v, isMono ? 'mono' : ''));
      el.scopeKv.append(wrap);
    }

    // Sources
    const sources = Array.isArray(report.sources) ? report.sources : [];
    el.sourcesList.replaceChildren();
    if (!sources.length) {
      el.sourcesList.append(node('li', '本报告未列出外部或本地来源条目。', 'brief-empty'));
    } else {
      for (const src of sources) {
        const li = node('li', undefined, 'source-item');
        const info = node('div');
        info.append(node('span', src.id || 'source', 'source-id'));
        const ext = isExternalSource(src);
        const a = node('a', `${src.label || src.url}${ext ? ' ↗' : ''}`, 'source-label');
        a.href = resolveReleaseUrl(src.url, src.external);
        if (ext) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        info.append(a);
        li.append(info, node('span', ext ? '外部来源' : '本地证据', 'source-kind-tag'));
        el.sourcesList.append(li);
      }
    }

    // Limitations
    const limits = Array.isArray(report.limitations) ? report.limitations : [];
    el.limitationsList.replaceChildren();
    if (!limits.length) {
      el.limitationsList.append(node('li', '本报告未列出额外边界限制。', 'brief-empty'));
    } else {
      limits.forEach((txt, idx) => {
        const li = node('li');
        li.append(
          node('span', String(idx + 1).padStart(2, '0'), 'limitation-idx'),
          node('span', txt)
        );
        el.limitationsList.append(li);
      });
    }
  }

  function renderReport(report) {
    state.activeReport = report;
    state.activeCategory = 'all';

    el.emptyState.hidden = true;
    el.reportView.hidden = false;

    const subj = parseSubject(report.subject);
    const synthetic = isSyntheticReport(report);
    const testnet = isTestnetReport(report);

    // Synthetic warning banner
    el.syntheticBanner.hidden = !synthetic;
    if (synthetic) {
      el.syntheticBannerTag.textContent = `SYNTHETIC · ${report.chainId || 'DEMO'}`;
    }

    // Hero metadata & title
    const chipLabel = synthetic
      ? `合成测试 · ${subj.kindLabel}`
      : testnet
      ? `测试网 · ${subj.kindLabel}`
      : `${formatReportKind(report.kind)} · ${subj.kindLabel}`;
    el.reportKindChip.textContent = chipLabel;
    el.reportKindChip.className = synthetic ? 'kind-chip is-synthetic' : testnet ? 'kind-chip' : 'kind-chip is-live';
    el.reportNetworkChip.textContent = report.chainId || '—';
    el.reportHeightChip.textContent = `截止区块 #${formatHeight(report.throughHeight)}`;
    el.reportTitle.textContent = report.title || report.id;
    el.reportSummary.textContent = report.summary || '';

    // Status counts strictly from report.claims
    const claims = Array.isArray(report.claims) ? report.claims : [];
    const counts = { verified: 0, signal: 0, missing: 0, conflict: 0 };
    for (const c of claims) {
      if (Object.hasOwn(counts, c.status)) counts[c.status] += 1;
    }
    el.kpiVerified.textContent = String(counts.verified);
    el.kpiSignal.textContent = String(counts.signal);
    el.kpiMissing.textContent = String(counts.missing);
    el.kpiConflict.textContent = String(counts.conflict);

    // First-screen Verified Conclusions
    const verifiedClaims = claims.filter((c) => c.status === 'verified');
    el.briefVerifiedList.replaceChildren();
    if (!verifiedClaims.length) {
      el.briefVerifiedList.append(node('li', '本报告暂无已核实条目，请结合待补证项与范围判断。', 'brief-empty'));
    } else {
      for (const c of verifiedClaims.slice(0, 3)) {
        const li = node('li');
        li.append(node('strong', `${c.label}：`), document.createTextNode(c.outcome || '已核实'));
        el.briefVerifiedList.append(li);
      }
    }

    // First-screen Missing / Conflict / Signal Gaps
    const gapClaims = claims
      .filter((c) => c.status === 'conflict' || c.status === 'missing' || c.status === 'signal')
      .sort((a, b) => (STATUS_META[b.status]?.order ?? 0) - (STATUS_META[a.status]?.order ?? 0));
    const hasConflict = counts.conflict > 0;
    el.briefGapBox.className = `brief-box ${hasConflict ? 'is-conflict' : 'is-missing'}`;
    el.briefGapTitle.textContent = hasConflict ? '有冲突与待补证项' : '关键待补证项';
    el.briefGapList.replaceChildren();
    if (gapClaims.length) {
      for (const c of gapClaims.slice(0, 3)) {
        const st = STATUS_META[c.status]?.label || c.status;
        const li = node('li');
        li.append(node('strong', `${c.label}（${st}）：`), document.createTextNode(c.detail || c.outcome || '待补证'));
        el.briefGapList.append(li);
      }
    } else if (Array.isArray(report.limitations) && report.limitations.length) {
      for (const lim of report.limitations.slice(0, 2)) {
        el.briefGapList.append(node('li', lim));
      }
    } else {
      el.briefGapList.append(node('li', '当前报告未标记待补证或有冲突条目。', 'brief-empty'));
    }

    // Obsidian Dossier Card — explicitly displays BOTH subject kind & subject value
    el.dossierMode.textContent = synthetic ? '模拟资料' : testnet ? '测试网归档' : '单节点历史归档';
    el.dossierSubjectLabel.textContent = `主体 · ${subj.kindLabel}`;
    el.dossierSubjectVal.textContent = subj.value || report.id;
    el.dossierId.textContent = report.id || '—';
    el.dossierSubjectKind.textContent = subj.kind ? `${subj.kindLabel} (${subj.kind})` : subj.kindLabel;
    el.dossierChain.textContent = report.chainId || '—';
    el.dossierHeight.textContent = formatHeight(report.throughHeight);

    updateVerifyLinks(report.id);
    renderRelatedBar(report);
    renderCategoryOverviewAndClaims(report);
    renderScopeAndSources(report);
    renderCatalogGrid(report.id);

    document.title = `${report.title || report.id} · Spec2Ship 0.2.0`;
  }

  // ==================== Navigation & Actions ====================
  function setActiveTab(tabName) {
    state.activeTab = tabName;
    const isClaims = tabName === 'claims';
    el.tabClaims.setAttribute('aria-selected', String(isClaims));
    el.tabClaims.tabIndex = isClaims ? 0 : -1;
    el.tabSources.setAttribute('aria-selected', String(!isClaims));
    el.tabSources.tabIndex = isClaims ? -1 : 0;
    el.panelClaims.hidden = !isClaims;
    el.panelSources.hidden = isClaims;
  }

  function pushUrlReport(reportId) {
    try {
      const target = reportHref(reportId);
      if (location.search !== `?report=${encodeURIComponent(reportId)}`) {
        history.pushState({ reportId }, '', target);
      }
    } catch {
      // Ignore on restricted file:// histories
    }
  }

  async function openReportById(reportId, pushHistory) {
    if (!state.catalog) return;
    const entry = state.catalog.reports.find(
      (r) => r.id === reportId || String(r.id).toLowerCase() === String(reportId).toLowerCase()
    );
    if (!entry) {
      if (pushHistory) pushUrlReport(reportId);
      renderUnknownState(reportId, false, true);
      return;
    }

    const { seq, signal } = beginNavigation();
    if (pushHistory) pushUrlReport(entry.id);

    try {
      const report = await loadReport(entry, signal);
      if (seq !== state.navSeq) return; // Discard stale response!
      renderReport(report);
    } catch (err) {
      if ((err && err.name === 'AbortError') || seq !== state.navSeq) return;
      renderUnknownState(`${reportId}（${err.message}）`, false, false);
    }
  }

  function exportActiveReportJson() {
    if (!state.activeReport) {
      showToast('当前无已载入报告可导出');
      return;
    }
    const raw = JSON.stringify(state.activeReport, null, 2) + '\n';
    const safeId = String(state.activeReport.id || 'report').replace(/[^a-zA-Z0-9_.-]/g, '_');
    const filename = `passport-${safeId}-${state.activeReport.throughHeight ?? 'snapshot'}.json`;
    const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`已导出原始 JSON：${filename}`);
  }

  // ==================== Search Combobox ====================
  function closeSuggestions() {
    el.searchSuggestions.hidden = true;
    el.searchInput.setAttribute('aria-expanded', 'false');
    el.searchInput.removeAttribute('aria-activedescendant');
    state.suggestionIndex = -1;
  }

  function renderSuggestions(query) {
    const q = String(query || '').trim();
    if (!q || !state.catalog) {
      closeSuggestions();
      return;
    }
    const hits = findMatches(q).slice(0, 7);
    state.suggestions = hits;
    state.suggestionIndex = -1;
    el.searchSuggestions.replaceChildren();

    if (!hits.length) {
      const emptyBtn = node('button', undefined, 'suggestion-item');
      emptyBtn.type = 'button';
      emptyBtn.id = 'suggestion-unknown';
      emptyBtn.setAttribute('role', 'option');
      const left = node('span');
      left.append(
        node('span', `按「${q}」查核（当前目录未收录）`, 'suggestion-title'),
        node('span', '按回车查看档案未收录说明或前往核对新主体', 'suggestion-meta')
      );
      emptyBtn.append(left, node('span', '未收录', 'status-badge st-missing'));
      emptyBtn.addEventListener('click', () => {
        closeSuggestions();
        pushUrlReport(q);
        renderUnknownState(q, false, true);
      });
      el.searchSuggestions.append(emptyBtn);
    } else {
      hits.forEach((entry, idx) => {
        const subj = parseSubject(entry.subject);
        const btn = node('button', undefined, 'suggestion-item');
        btn.type = 'button';
        btn.id = `suggestion-${idx}`;
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', 'false');
        const left = node('span');
        left.append(
          node('span', entry.title || entry.id, 'suggestion-title'),
          node('span', `${entry.id} · ${subj.kindLabel} ${subj.value}`, 'suggestion-meta')
        );
        const tag = isSyntheticReport(entry) ? '合成测试' : subj.kindLabel;
        btn.append(left, node('span', tag, isSyntheticReport(entry) ? 'kind-chip is-synthetic' : 'kind-chip'));
        btn.addEventListener('click', () => {
          closeSuggestions();
          el.searchInput.value = entry.id;
          el.searchClearBtn.hidden = false;
          openReportById(entry.id, true);
        });
        el.searchSuggestions.append(btn);
      });
    }

    el.searchSuggestions.hidden = false;
    el.searchInput.setAttribute('aria-expanded', 'true');
  }

  function highlightSuggestion(nextIdx) {
    const items = Array.from(el.searchSuggestions.querySelectorAll('[role="option"]'));
    if (!items.length) return;
    const bounded = (nextIdx + items.length) % items.length;
    state.suggestionIndex = bounded;
    items.forEach((item, idx) => {
      item.setAttribute('aria-selected', String(idx === bounded));
    });
    el.searchInput.setAttribute('aria-activedescendant', items[bounded].id);
  }

  // ==================== Event Wiring ====================
  function bindEvents() {
    el.brandLink.addEventListener('click', (e) => {
      if (!state.catalog || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      el.searchInput.value = '';
      el.searchClearBtn.hidden = true;
      closeSuggestions();
      const defaultId = state.catalog.defaultReport || state.catalog.reports[0]?.id;
      if (defaultId) openReportById(defaultId, true);
    });

    el.dossierSubjectVal.addEventListener('click', () => {
      if (state.activeReport) {
        const subj = parseSubject(state.activeReport.subject);
        copyToClipboard(subj.value || state.activeReport.id, `${subj.kindLabel}标识`);
      }
    });

    el.exportJsonBtn.addEventListener('click', exportActiveReportJson);

    // Search events
    el.searchInput.addEventListener('input', () => {
      const val = el.searchInput.value;
      el.searchClearBtn.hidden = val.length === 0;
      renderSuggestions(val);
    });

    el.searchInput.addEventListener('keydown', (e) => {
      if (el.searchSuggestions.hidden) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightSuggestion(state.suggestionIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightSuggestion(state.suggestionIndex <= 0 ? 0 : state.suggestionIndex - 1);
      } else if (e.key === 'Escape') {
        closeSuggestions();
      } else if (e.key === 'Enter' && state.suggestionIndex >= 0) {
        const items = el.searchSuggestions.querySelectorAll('[role="option"]');
        if (items[state.suggestionIndex]) {
          e.preventDefault();
          items[state.suggestionIndex].click();
        }
      }
    });

    el.searchClearBtn.addEventListener('click', () => {
      el.searchInput.value = '';
      el.searchClearBtn.hidden = true;
      closeSuggestions();
      el.searchInput.focus();
      if (!state.activeReport && state.catalog) {
        const defId = state.catalog.defaultReport || state.catalog.reports[0]?.id;
        if (defId) openReportById(defId, true);
      }
    });

    el.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      closeSuggestions();
      const q = el.searchInput.value.trim();
      if (!q) {
        if (state.catalog) {
          const defId = state.catalog.defaultReport || state.catalog.reports[0]?.id;
          if (defId) openReportById(defId, true);
        }
        return;
      }
      const hits = findMatches(q);
      if (hits.length) {
        openReportById(hits[0].id, true);
      } else {
        pushUrlReport(q);
        renderUnknownState(q, false, true);
      }
    });

    document.addEventListener('click', (e) => {
      if (!el.searchForm.contains(e.target) && !el.searchSuggestions.contains(e.target)) {
        closeSuggestions();
      }
    });

    // Keyboard-accessible tabs
    const tabs = [el.tabClaims, el.tabSources];
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => setActiveTab(tab === el.tabClaims ? 'claims' : 'sources'));
      tab.addEventListener('keydown', (e) => {
        const map = {
          ArrowRight: (idx + 1) % tabs.length,
          ArrowLeft: (idx + tabs.length - 1) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        };
        if (!Object.hasOwn(map, e.key)) return;
        e.preventDefault();
        const nextTab = tabs[map[e.key]];
        nextTab.focus();
        setActiveTab(nextTab === el.tabClaims ? 'claims' : 'sources');
      });
    });

    // Browser Back/Forward support — invalidates any in-flight request immediately
    window.addEventListener('popstate', () => {
      invalidatePendingRequests();
      routeFromLocation(false);
    });
  }

  async function routeFromLocation(pushHistory) {
    if (!state.catalog) return;
    const params = new URLSearchParams(location.search);
    const requested = (params.get('report') || '').trim();

    if (requested) {
      el.searchInput.value = requested;
      el.searchClearBtn.hidden = false;
      const exact = state.catalog.reports.find(
        (r) => r.id === requested || String(r.id).toLowerCase() === requested.toLowerCase()
      );
      if (exact) {
        await openReportById(exact.id, pushHistory);
        return;
      }
      const idMatches = findMatches(requested);
      if (idMatches.length && allIdentifiers(idMatches[0]).some((x) => x.toLowerCase() === requested.toLowerCase())) {
        await openReportById(idMatches[0].id, pushHistory);
        return;
      }
      renderUnknownState(requested, false, true);
      return;
    }

    el.searchInput.value = '';
    el.searchClearBtn.hidden = true;
    const defaultId =
      state.catalog.defaultReport ||
      state.catalog.reports.find((r) => /refund|退款/i.test(`${r.id} ${r.title}`))?.id ||
      state.catalog.reports[0]?.id;

    if (defaultId) {
      await openReportById(defaultId, pushHistory);
    } else {
      renderUnknownState('空目录', true, true);
    }
  }

  // ==================== Boot ====================
  async function boot() {
    bindEvents();
    state.catalog = await loadCatalog();

    if (!state.catalog) {
      el.catalogMetaLine.textContent = '未检测到发布目录（resources/release/catalog.json 或 window.PASSPORT_RELEASE）';
      renderUnknownState('', true, true);
      return;
    }

    seedExplicitRelationsFromMemory();

    const total = state.catalog.reports.length;
    const mainnetCount = state.catalog.reports.filter(entry => entry.kind === 'mainnet').length;
    const sampleCount = state.catalog.reports.filter(entry => entry.kind === 'synthetic').length;
    el.catalogMetaLine.textContent = `${total} 份报告 · ${mainnetCount} 份主网观测 · ${sampleCount} 份模拟`;
    el.footerDataSource.textContent = `Spec2Ship · 机构试点版 0.2.0 · 数据来源：${
      state.loadSource === 'fetch' ? 'resources/release/catalog.json' : 'window.PASSPORT_RELEASE 离线快照'
    }`;

    await routeFromLocation(false);
    prefetchMeIdRelations();
  }

  boot();
})();
