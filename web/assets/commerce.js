'use strict';

(() => {
  const $ = id => document.getElementById(id);

  const ROLE_LABELS = new Map([
    ['buyer', '采购经办'],
    ['finance', '财务对账（只读）'],
    ['reader', '风控取件'],
  ]);
  const NETWORK_LABELS = new Map([
    ['eip155:84532', 'Base Sepolia 测试网'],
    ['mechain_400-1', 'ME Hub 测试网'],
    ['eip155:400', 'ME EVM 测试网'],
  ]);
  const RAIL_LABELS = new Map([
    ['invoice', '月结账单'],
    ['x402', 'x402 按次结算'],
    ['direct', '按报价直转'],
  ]);
  const STATUS_LABELS = new Map([
    ['quoted', ['已报价', 'badge-warn']],
    ['accepted', ['已确认', 'badge-ok']],
    ['cancelled', ['已取消', '']],
    ['expired', ['已过期', 'badge-bad']],
  ]);
  const PAYMENT_LABELS = new Map([
    ['unpaid', ['未付款', '']],
    ['pending', ['待确认', 'badge-warn']],
    ['due', ['待月结', 'badge-warn']],
    ['paid', ['已付款', 'badge-ok']],
    ['refunded', ['已退款', 'badge-bad']],
  ]);
  const DELIVERY_LABELS = new Map([
    ['locked', ['未开放', '']],
    ['ready', ['可取件', 'badge-ok']],
    ['received', ['已签收', 'badge-ok']],
    ['blocked', ['原件停用', 'badge-bad']],
  ]);
  const ENTRY_KIND_LABELS = new Map([
    ['invoice', ['应收账单', 'badge-warn']],
    ['settlement', ['结算入账', 'badge-ok']],
    ['suspense', ['待核暂挂', 'badge-warn']],
    ['refund', ['退款', 'badge-bad']],
    ['void', ['应收冲销', '']],
    ['release', ['待认领转出', 'badge-warn']],
  ]);

  const CASE_RE = /^[A-Za-z0-9_-]{1,48}$/;

  let state = null;
  let lastSessionKey = null;
  let nextOffset = null;
  let selectedOrderId = null;
  let busy = false;
  let pendingQuoteKey = null;
  let pendingRequestId = null;
  let activePickup = null; // { orderId, htmlUrl, pdfUrl, manifestUrl, reportUrl, manifest, isReplacement, acked }
  let pickupSeq = 0;
  const blobUrls = [];
  let updates = null;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function revokeBlobs() {
    pickupSeq++;
    for (const url of blobUrls.splice(0)) URL.revokeObjectURL(url);
    activePickup = null;
  }

  function formatTestUsdc(raw) {
    const s = String(raw ?? '').trim();
    if (!/^-?\d+$/.test(s)) return '—';
    const neg = s.startsWith('-');
    const val = BigInt(neg ? s.slice(1) : s);
    const whole = val / 1000000n;
    const fracRaw = (val % 1000000n).toString().padStart(6, '0');
    const trimmed = fracRaw.replace(/0+$/, '');
    const frac = trimmed.length >= 2 ? trimmed : fracRaw.slice(0, 2);
    return `${neg ? '-' : ''}${whole.toLocaleString('en-US')}.${frac} 测试 USDC`;
  }

  function formatUtc(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  }

  function formatNetwork(net) {
    if (!net) return '本地测试环境';
    return NETWORK_LABELS.get(net) || net;
  }

  function makeBadge(map, key) {
    const entry = map.get(key);
    const label = entry ? entry[0] : String(key ?? '—');
    const cls = entry && entry[1] ? `badge ${entry[1]}` : 'badge';
    return el('span', label, cls);
  }

  function setBanner(text, tone = '', retryFn = null) {
    const box = $('status-banner');
    box.replaceChildren();
    if (!text) {
      box.hidden = true;
      box.className = 'banner';
      return;
    }
    box.className = tone ? `banner banner-${tone}` : 'banner';
    box.append(el('div', text));
    if (retryFn) {
      const actions = el('div', null, 'banner-actions');
      const retryBtn = el('button', '重试', 'btn btn-sm');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', retryFn);
      actions.append(retryBtn);
      box.append(actions);
    }
    box.hidden = false;
  }

  function addKv(dl, label, value, mono = false) {
    dl.append(el('dt', label));
    const dd = el('dd', value ?? '—', mono ? 'mono' : '');
    dl.append(dd);
  }

  function addKvNode(dl, label, node) {
    dl.append(el('dt', label));
    const dd = el('dd');
    dd.append(node);
    dl.append(dd);
  }

  async function apiJson(url, options = {}) {
    const init = {
      method: options.method || 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: {},
    };
    if (options.timeoutMs) {
      init.signal = AbortSignal.timeout(options.timeoutMs);
    }
    if (options.body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    const response = await fetch(url, init);
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const err = new Error(data?.error || `请求失败（HTTP ${response.status}）`);
      err.status = response.status;
      throw err;
    }
    return data;
  }

  function decodeBase64Bytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function updateProductHint() {
    const hint = $('q-product-hint');
    if (!state || !Array.isArray(state.products)) {
      hint.textContent = '';
      return;
    }
    const sku = $('q-sku').value;
    const product = state.products.find(p => p.sku === sku);
    if (!product) {
      hint.textContent = '';
      return;
    }
    const ed = product.edition ?? product.revision;
    hint.textContent = `报价：${formatTestUsdc(product.amount)} · 观察主体：${product.subject} · 报告版本：V${ed}`;
  }

  function renderQuoteForm() {
    const panel = $('quote-panel');
    if (state.role !== 'buyer') {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const select = $('q-sku');
    const prev = select.value;
    const products = Array.isArray(state.products) ? state.products : [];
    select.replaceChildren();
    if (!products.length) {
      const opt = el('option', '暂无可采购报告商品');
      opt.value = '';
      select.append(opt);
      $('q-submit').disabled = true;
    } else {
      for (const p of products) {
        const opt = el('option', `${p.title}（${formatTestUsdc(p.amount)}）`);
        opt.value = p.sku;
        select.append(opt);
      }
      if (prev && products.some(p => p.sku === prev)) select.value = prev;
      $('q-submit').disabled = busy;
    }
    updateProductHint();
  }

  function getFilteredOrders() {
    const orders = Array.isArray(state?.orders) ? state.orders : [];
    const fStatus = $('filter-status').value;
    const fPayment = $('filter-payment').value;
    const fDelivery = $('filter-delivery').value;
    const q = $('filter-search').value.trim().toLowerCase();
    return orders.filter(o => {
      if (fStatus && o.status !== fStatus) return false;
      if (fPayment && o.payment !== fPayment) return false;
      if (fDelivery && o.delivery !== fDelivery) return false;
      if (!q) return true;
      const hay = [o.id, o.caseId, o.title, o.subject, o.reportId, o.tx]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderOrdersList() {
    const listEl = $('order-list');
    const allOrders = Array.isArray(state?.orders) ? state.orders : [];
    const filtered = getFilteredOrders();

    const moreHint = nextOffset !== null && nextOffset !== undefined ? '（尚有更多）' : '';
    $('orders-count').textContent = `已加载 ${allOrders.length} 笔${moreHint} · 当前显示 ${filtered.length} 笔`;

    const moreWrap = $('orders-more-wrap');
    if (nextOffset !== null && nextOffset !== undefined) {
      moreWrap.hidden = false;
      $('btn-load-more').disabled = busy;
    } else {
      moreWrap.hidden = true;
    }

    if (!filtered.length) {
      if (selectedOrderId !== null) {
        selectedOrderId = null;
        revokeBlobs();
      }
    } else if (!filtered.some(o => o.id === selectedOrderId)) {
      selectedOrderId = filtered[0].id;
      if (activePickup && activePickup.orderId !== selectedOrderId) revokeBlobs();
    }

    listEl.replaceChildren();
    if (!filtered.length) {
      listEl.append(el('div', allOrders.length ? '没有符合筛选条件的订单。' : '暂无采购订单。', 'empty-state'));
      return;
    }

    for (const order of filtered) {
      const selected = order.id === selectedOrderId;
      const btn = el('button', null, selected ? 'order-item order-item-selected' : 'order-item');
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');

      const top = el('div', null, 'order-item-top');
      top.append(
        el('span', `${order.title || order.sku} · ${order.caseId}`, 'order-item-title'),
        el('span', formatTestUsdc(order.amount), 'order-item-amount')
      );

      const meta = el('div', null, 'order-item-meta');
      meta.append(
        makeBadge(STATUS_LABELS, order.status),
        makeBadge(PAYMENT_LABELS, order.payment),
        makeBadge(DELIVERY_LABELS, order.delivery),
        el('span', RAIL_LABELS.get(order.rail) || order.rail),
        el('span', formatUtc(order.createdAt))
      );

      btn.append(top, meta);
      btn.addEventListener('click', () => {
        if (selectedOrderId !== order.id) {
          selectedOrderId = order.id;
          if (!busy) setBanner('');
          if (activePickup && activePickup.orderId !== order.id) revokeBlobs();
          renderOrdersList();
          renderOrderDetail();
          updates.onOrderSelected(order);
        }
      });
      listEl.append(btn);
    }
  }

  function renderPickupBox(order) {
    const box = $('pickup-box');
    box.replaceChildren();
    if (!activePickup || activePickup.orderId !== order.id) {
      box.hidden = true;
      return;
    }

    const ed = activePickup.manifest?.delivery?.value?.edition;
    const pickupLead = activePickup.isReplacement && ed !== undefined && ed !== null
      ? `更正版 V${ed} 交付包已由服务端复核匹配。如需独立离线验签，请将网页与 PDF 存于同一文件夹后使用本地核验工具。`
      : '服务端已复核本次交付文件匹配。如需独立离线验签，请将网页与 PDF 存于同一文件夹后使用本地核验工具。';
    box.append(el('p', pickupLead));

    const links = el('div', null, 'pickup-links');

    const openHtml = el('a', '打开交互报告 ↗', 'btn btn-sm btn-primary');
    openHtml.href = activePickup.htmlUrl;
    openHtml.target = '_blank';
    openHtml.rel = 'noopener';

    const dlHtml = el('a', '下载 HTML', 'btn btn-sm');
    dlHtml.href = activePickup.htmlUrl;
    dlHtml.download = '指定地址风险护照.html';

    const dlPdf = el('a', '下载 PDF', 'btn btn-sm');
    dlPdf.href = activePickup.pdfUrl;
    dlPdf.download = '指定地址风险护照.pdf';

    const dlManifest = el('a', '下载核验清单', 'btn btn-sm');
    dlManifest.href = activePickup.manifestUrl;
    dlManifest.download = 'manifest.json';

    links.append(openHtml, dlHtml, dlPdf, dlManifest);

    if (activePickup.reportUrl) {
      const dlReport = el('a', '下载报告数据（report.json）', 'btn btn-sm');
      dlReport.href = activePickup.reportUrl;
      dlReport.download = 'report.json';
      links.append(dlReport);
    }

    box.append(links);

    const digest = activePickup.manifest?.receiptDigest;
    const isReplacementMatch = activePickup.isReplacement && updates.isMatchingReplacement(activePickup, order.id);
    const needsAck = digest && !activePickup.acked && (isReplacementMatch || order.delivery !== 'received');
    if (needsAck && (state.role === 'buyer' || state.role === 'reader')) {
      const ackWrap = el('div', null, 'pickup-links');
      const ackBtn = el('button', isReplacementMatch ? '确认收件（更正版）' : '确认收件', 'btn btn-sm btn-primary');
      ackBtn.type = 'button';
      ackBtn.disabled = busy;
      ackBtn.addEventListener('click', () => {
        ackBtn.disabled = true;
        void runAck(order.id, digest);
      });
      ackWrap.append(ackBtn);
      box.append(ackWrap);
    }

    box.hidden = false;
  }

  function renderOrderDetail() {
    const empty = $('order-detail-empty');
    const detail = $('order-detail');
    const roleNote = $('detail-role-note');
    roleNote.textContent = state.role === 'finance' ? '财务只读视图' : '';

    const filtered = getFilteredOrders();
    const order = filtered.find(o => o.id === selectedOrderId);
    if (!order) {
      empty.textContent = (state?.orders?.length && !filtered.length)
        ? '当前筛选条件下无匹配订单。'
        : '请从左侧选择一笔订单查看详情、操作或取件。';
      empty.hidden = false;
      detail.hidden = true;
      return;
    }

    empty.hidden = true;
    detail.hidden = false;

    const isPaidOrDone = order.payment === 'paid' || order.status === 'accepted';
    const kv = $('detail-kv');
    kv.replaceChildren();
    addKv(kv, '案件编号', order.caseId, true);
    addKv(kv, '报告商品', order.title || order.sku);
    addKv(kv, '报价金额', formatTestUsdc(order.amount));
    addKv(kv, '结算方式', RAIL_LABELS.get(order.rail) || order.rail);
    addKvNode(kv, '订单状态', makeBadge(STATUS_LABELS, order.status));
    addKvNode(kv, '资金状态', makeBadge(PAYMENT_LABELS, order.payment));
    addKvNode(kv, '交付状态', makeBadge(DELIVERY_LABELS, order.delivery));
    if (order.edition !== undefined && order.edition !== null) {
      addKv(kv, '报告版本', `V${order.edition}`);
    }
    if (order.subject) addKv(kv, '观察主体', order.subject, true);
    addKv(kv, isPaidOrDone ? '订单时间' : '创建时间', formatUtc(order.createdAt));
    if (order.status === 'quoted' && order.expiresAt) {
      addKv(kv, '报价有效期至', formatUtc(order.expiresAt));
    }

    const techKv = $('detail-tech-kv');
    techKv.replaceChildren();
    addKv(techKv, '订单编号', order.id, true);
    addKv(techKv, '商品编码', order.sku, true);
    addKv(techKv, '报告编号', order.reportId, true);
    addKv(techKv, '原签名修订号', String(order.revision ?? '—'));
    if (order.status !== 'quoted' && order.expiresAt) {
      addKv(techKv, '原报价截止', formatUtc(order.expiresAt));
    }
    if (order.tx) addKv(techKv, '付款交易哈希', order.tx, true);

    const actions = $('detail-actions');
    actions.replaceChildren();

    if (state.role === 'buyer' && order.status === 'quoted') {
      if (order.delivery !== 'blocked') {
        const acceptBtn = el('button', '确认下单', 'btn btn-primary');
        acceptBtn.type = 'button';
        acceptBtn.disabled = busy;
        acceptBtn.addEventListener('click', () => {
          const msg = order.rail === 'invoice'
            ? '月结订单已确认。'
            : '订单已确认。非月结方式须由独立付款端完成测试币结算。';
          void runOrderAction(order.id, 'accept', {}, msg, order.rail !== 'invoice' ? 'warn' : 'ok');
        });
        actions.append(acceptBtn);
      } else {
        actions.append(el('span', '原件已停用，当前报价不可确认下单。', 'panel-note'));
      }

      const cancelBtn = el('button', '取消报价', 'btn btn-danger');
      cancelBtn.type = 'button';
      cancelBtn.disabled = busy;
      cancelBtn.addEventListener('click', () => {
        void runOrderAction(order.id, 'cancel', {}, '报价已取消。', 'ok');
      });

      actions.append(cancelBtn);
    }

    if ((state.role === 'buyer' || state.role === 'reader') &&
        (order.delivery === 'ready' || order.delivery === 'received')) {
      const eligibleForStatus = order.payment === 'paid' || order.payment === 'due';
      const allowOriginal = !eligibleForStatus || updates.canPickupOriginal(order);
      if (allowOriginal) {
        const superseded = eligibleForStatus && updates.isSuperseded(order);
        const pickupLabel = superseded
          ? '取件（原版仅供归档）'
          : (order.delivery === 'received' ? '重新取件' : '取件并校验文件');
        const pickupBtn = el('button', pickupLabel, superseded ? 'btn' : 'btn btn-primary');
        pickupBtn.type = 'button';
        pickupBtn.disabled = busy;
        pickupBtn.addEventListener('click', () => void runPickup(order));
        actions.append(pickupBtn);
      }
    }

    const hasStatusCard = updates.isEligibleOrder(order, state.role);
    if (!actions.childNodes.length) {
      if (hasStatusCard) {
        actions.hidden = true;
      } else {
        actions.hidden = false;
        let note = '当前状态下暂无可执行操作。';
        if (state.role === 'finance') note = '财务角色仅支持只读查看订单与账目对账。';
        else if (order.status === 'accepted' && order.delivery === 'locked' && order.rail !== 'invoice') {
          note = '等待独立付款端完成测试币结算后开放取件。';
        }
        actions.append(el('span', note, 'panel-note'));
      }
    } else {
      actions.hidden = false;
    }

    updates.renderStatusCard(order);
    renderPickupBox(order);
  }

  function renderEntries() {
    const panel = $('entries-panel');
    const entries = Array.isArray(state?.entries) ? state.entries : [];
    if (state.role !== 'finance' && !entries.length) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;

    const empty = $('entries-empty');
    const wrap = $('entries-table-wrap');
    const tbody = $('entries-tbody');
    tbody.replaceChildren();

    if (!entries.length) {
      empty.hidden = false;
      wrap.hidden = true;
      return;
    }
    empty.hidden = true;
    wrap.hidden = false;

    for (const item of entries) {
      const tr = el('tr');
      const tdKind = el('td');
      tdKind.append(makeBadge(ENTRY_KIND_LABELS, item.kind));
      tr.append(
        tdKind,
        el('td', item.orderId || '—', 'mono'),
        el('td', formatTestUsdc(item.amount)),
        el('td', item.reference || '—', 'mono'),
        el('td', formatUtc(item.createdAt))
      );
      tbody.append(tr);
    }
  }

  function renderAll() {
    $('auth-gate').hidden = true;
    $('app-body').hidden = false;
    $('session-meta').hidden = false;
    $('meta-org').textContent = `机构：${state.org || '—'}`;
    $('meta-role').textContent = ROLE_LABELS.get(state.role) || state.role;
    $('meta-network').textContent = formatNetwork(state.network);
    $('btn-refresh').disabled = busy;

    renderQuoteForm();
    renderOrdersList();
    renderOrderDetail();
    renderEntries();
    updates.ensureWatch(lastSessionKey);
    const curOrder = getFilteredOrders().find(o => o.id === selectedOrderId) || null;
    updates.onOrderSelected(curOrder);
  }

  function handleAuthLoss(message) {
    updates.resetAll();
    revokeBlobs();
    state = null;
    lastSessionKey = null;
    nextOffset = null;
    selectedOrderId = null;
    $('app-body').hidden = true;
    $('session-meta').hidden = true;
    $('auth-reason').textContent = message || '当前未登录机构测试会话。';
    $('auth-gate').hidden = false;
    setBanner('');
  }

  async function loadCommerce(silentBanner = false) {
    if (busy) return;
    busy = true;
    $('btn-refresh').disabled = true;
    if (!silentBanner) setBanner('正在同步机构订单与会话状态…');
    try {
      const data = await apiJson('/api/commerce');
      const sessionKey = `${data.org || ''}|${data.role || ''}`;
      if (lastSessionKey !== null && lastSessionKey !== sessionKey) {
        updates.resetAll();
        revokeBlobs();
        selectedOrderId = null;
      }
      lastSessionKey = sessionKey;
      state = data;
      nextOffset = Number.isInteger(data.nextOffset) ? data.nextOffset : null;
      busy = false;
      renderAll();
      if (!silentBanner) setBanner('');
    } catch (err) {
      busy = false;
      $('btn-refresh').disabled = false;
      if (err.status === 401 || err.status === 403) {
        handleAuthLoss(err.message);
      } else {
        setBanner(err.message || '加载失败，请重试。', 'err', () => void loadCommerce(false));
      }
    }
  }

  let syncInFlight = false;
  async function backgroundSyncCommerce() {
    if (busy || syncInFlight || !state) return;
    syncInFlight = true;
    try {
      const data = await apiJson('/api/commerce');
      const sessionKey = `${data.org || ''}|${data.role || ''}`;
      if (lastSessionKey !== sessionKey) {
        updates.resetAll();
        revokeBlobs();
        selectedOrderId = null;
        lastSessionKey = sessionKey;
        state = data;
        nextOffset = Number.isInteger(data.nextOffset) ? data.nextOffset : null;
        renderAll();
        return;
      }
      state.products = data.products;
      const incoming = Array.isArray(data.orders) ? data.orders : [];
      const incomingIds = new Set(incoming.map(o => o.id));
      const tail = (state.orders || []).filter(o => !incomingIds.has(o.id));
      state.orders = [...incoming, ...tail];
      if (Array.isArray(data.entries)) state.entries = data.entries;
      renderQuoteForm();
      renderOrdersList();
      renderOrderDetail();
      renderEntries();
    } catch (err) {
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
    } finally {
      syncInFlight = false;
    }
  }

  async function loadMoreOrders() {
    if (busy || nextOffset === null || !state) return;
    busy = true;
    $('btn-load-more').disabled = true;
    setBanner('正在加载更多订单…');
    try {
      const data = await apiJson(`/api/commerce?offset=${encodeURIComponent(String(nextOffset))}`);
      const sessionKey = `${data.org || ''}|${data.role || ''}`;
      if (lastSessionKey !== sessionKey) {
        revokeBlobs();
        selectedOrderId = null;
        lastSessionKey = sessionKey;
        state = data;
      } else {
        const seenOrders = new Set((state.orders || []).map(o => o.id));
        for (const o of (data.orders || [])) {
          if (!seenOrders.has(o.id)) {
            state.orders.push(o);
            seenOrders.add(o.id);
          }
        }
        const seenEntries = new Set((state.entries || []).map(e => e.id));
        for (const e of (data.entries || [])) {
          if (!seenEntries.has(e.id)) {
            state.entries.push(e);
            seenEntries.add(e.id);
          }
        }
      }
      nextOffset = Number.isInteger(data.nextOffset) ? data.nextOffset : null;
      busy = false;
      renderAll();
      setBanner('');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) {
        handleAuthLoss(err.message);
      } else {
        $('btn-load-more').disabled = false;
        setBanner(err.message || '加载更多失败，请重试。', 'err', () => void loadMoreOrders());
      }
    }
  }

  async function runOrderAction(orderId, action, body, successMsg, tone = 'ok') {
    if (busy) return;
    busy = true;
    renderOrderDetail();
    setBanner('正在提交操作，请稍候…');
    try {
      await apiJson(`/api/commerce/orders/${encodeURIComponent(orderId)}/${action}`, {
        method: 'POST',
        body,
      });
      busy = false;
      await loadCommerce(true);
      setBanner(successMsg, tone);
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) {
        handleAuthLoss(err.message);
      } else {
        renderOrderDetail();
        setBanner(err.message || '操作失败，请重试。', 'err');
      }
    }
  }

  function storePickupPayload(orderId, data, isReplacement = false) {
    for (const url of blobUrls.splice(0)) URL.revokeObjectURL(url);
    const htmlUrl = URL.createObjectURL(new Blob([decodeBase64Bytes(data.html)], { type: 'text/html;charset=utf-8' }));
    const pdfUrl = URL.createObjectURL(new Blob([decodeBase64Bytes(data.pdf)], { type: 'application/pdf' }));
    const manifestUrl = URL.createObjectURL(new Blob([JSON.stringify(data.manifest, null, 2)], { type: 'application/json;charset=utf-8' }));
    blobUrls.push(htmlUrl, pdfUrl, manifestUrl);
    let reportUrl = null;
    if (data.report !== undefined && data.report !== null) {
      reportUrl = URL.createObjectURL(new Blob([JSON.stringify(data.report, null, 2)], { type: 'application/json;charset=utf-8' }));
      blobUrls.push(reportUrl);
    }
    activePickup = { orderId, htmlUrl, pdfUrl, manifestUrl, reportUrl, manifest: data.manifest, isReplacement, acked: false };
  }

  async function runAck(orderId, receiptDigest) {
    if (busy) return;
    busy = true;
    renderOrderDetail();
    setBanner('正在确认收件…');
    try {
      await apiJson(`/api/commerce/orders/${encodeURIComponent(orderId)}/ack`, {
        method: 'POST',
        body: { receiptDigest },
      });
      if (activePickup && activePickup.orderId === orderId && activePickup.manifest?.receiptDigest === receiptDigest) {
        activePickup.acked = true;
      }
      busy = false;
      await loadCommerce(true);
      setBanner('收件已确认。', 'ok');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else {
        renderOrderDetail();
        setBanner(err.message || '确认收件失败，请重试。', 'err');
      }
    }
  }

  async function runPickup(order) {
    if (busy) return;
    const seq = ++pickupSeq;
    busy = true;
    renderOrderDetail();
    setBanner('正在取件并等待服务端复核文件摘要…');
    try {
      const data = await apiJson(`/api/commerce/orders/${encodeURIComponent(order.id)}/pickup`, {
        method: 'POST',
        body: {},
      });
      if (seq !== pickupSeq || selectedOrderId !== order.id) {
        busy = false;
        return;
      }
      if (!data?.verified || typeof data.html !== 'string' || typeof data.pdf !== 'string' || !data.manifest) {
        throw new Error('服务端未返回已复核的完整交付包。');
      }
      storePickupPayload(order.id, data, false);

      busy = false;
      await loadCommerce(true);
      setBanner('取件成功：服务端已复核本次文件匹配，请下载交付包。', 'ok');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) {
        handleAuthLoss(err.message);
      } else {
        renderOrderDetail();
        setBanner(err.message || '取件失败，请重试。', 'err');
      }
    }
  }

  $('quote-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || state?.role !== 'buyer') return;

    const sku = $('q-sku').value;
    const caseId = $('q-case').value.trim();
    const rail = $('q-rail').value;

    if (!sku) {
      setBanner('请选择报告商品。', 'err');
      return;
    }
    if (!CASE_RE.test(caseId)) {
      setBanner('案件编号仅允许 1–48 位 ASCII 字母、数字、短横线（-）或下划线（_）。', 'err');
      return;
    }

    const key = `${caseId}|${sku}|${rail}`;
    if (pendingQuoteKey !== key || !pendingRequestId) {
      pendingQuoteKey = key;
      pendingRequestId = crypto.randomUUID();
    }

    busy = true;
    $('q-submit').disabled = true;
    setBanner('正在发起询价…');
    try {
      const data = await apiJson('/api/commerce/quotes', {
        method: 'POST',
        body: { caseId, sku, rail, requestId: pendingRequestId },
      });
      pendingQuoteKey = null;
      pendingRequestId = null;
      if (data?.order?.id) {
        selectedOrderId = data.order.id;
        revokeBlobs();
      }
      busy = false;
      await loadCommerce(true);
      setBanner(`询价已生成（案件 ${caseId}），请在右侧确认下单或取消。`, 'ok');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) {
        handleAuthLoss(err.message);
      } else {
        $('q-submit').disabled = false;
        setBanner(`${err.message || '询价失败'}（再次提交将复用原请求号防重复）`, 'err');
      }
    }
  });

  for (const id of ['q-sku', 'q-case', 'q-rail']) {
    $(id).addEventListener('input', () => {
      pendingQuoteKey = null;
      pendingRequestId = null;
      if (id === 'q-sku') updateProductHint();
    });
  }

  for (const id of ['filter-status', 'filter-payment', 'filter-delivery', 'filter-search']) {
    $(id).addEventListener('input', () => {
      renderOrdersList();
      renderOrderDetail();
      const curOrder = getFilteredOrders().find(o => o.id === selectedOrderId) || null;
      updates.onOrderSelected(curOrder);
    });
  }

  updates = window.CommerceUpdates({
    $,
    el,
    apiJson,
    formatUtc,
    formatTestUsdc,
    setBanner,
    revokeBlobs,
    getRole: () => state?.role || null,
    getSelectedOrder: () => getFilteredOrders().find(o => o.id === selectedOrderId) || null,
    isBusy: () => busy,
    setBusy: val => {
      busy = Boolean(val);
      renderOrderDetail();
    },
    onAuthLoss: handleAuthLoss,
    onStatusChanged: () => renderOrderDetail(),
    onSelectOrder: id => {
      selectedOrderId = id;
      if (!busy) setBanner('');
      revokeBlobs();
      renderOrdersList();
      renderOrderDetail();
      const target = getFilteredOrders().find(o => o.id === id) || null;
      updates.onOrderSelected(target);
    },
    onSelectOrderForce: id => {
      if ((state?.orders || []).some(o => o.id === id) && !getFilteredOrders().some(o => o.id === id)) {
        $('filter-status').value = '';
        $('filter-payment').value = '';
        $('filter-delivery').value = '';
        $('filter-search').value = '';
      }
      selectedOrderId = id;
      if (!busy) setBanner('');
      revokeBlobs();
      renderOrdersList();
      renderOrderDetail();
      const target = getFilteredOrders().find(o => o.id === id) || null;
      updates.onOrderSelected(target);
    },
    onReloadOrders: silent => loadCommerce(silent),
    onBackgroundSync: backgroundSyncCommerce,
    onPickupPayload: storePickupPayload,
    getActivePickup: () => activePickup,
    bumpPickupSeq: () => ++pickupSeq,
    getPickupSeq: () => pickupSeq,
  });

  $('btn-load-more').addEventListener('click', () => void loadMoreOrders());
  $('btn-refresh').addEventListener('click', () => void loadCommerce(false));
  $('btn-retry-auth').addEventListener('click', () => void loadCommerce(false));

  window.addEventListener('beforeunload', () => {
    updates.stopWatch();
    revokeBlobs();
  });

  void loadCommerce(false);
})();
