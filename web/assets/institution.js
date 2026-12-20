'use strict';

(() => {
  const hosted = location.protocol === 'https:';
  const $ = id => document.getElementById(id);

  const ROLE_LABELS = new Map([
    ['buyer', 'Procurement'],
    ['finance', 'Finance (Read-only)'],
    ['reader', 'Risk Reader'],
  ]);
  const NETWORK_LABELS = new Map([
    ['eip155:84532', 'Base Sepolia testnet'],
    ['mechain_400-1', 'ME Hub testnet'],
    ['eip155:400', 'ME EVM testnet'],
  ]);
  const RAIL_LABELS = new Map([
    ['invoice', 'Monthly invoice'],
    ['x402', 'x402 per-request'],
    ['direct', 'Direct transfer'],
  ]);
  const STATUS_LABELS = new Map([
    ['quoted', ['Quoted', 'badge-warn']],
    ['accepted', ['Confirmed', 'badge-ok']],
    ['cancelled', ['Cancelled', '']],
    ['expired', ['Expired', 'badge-bad']],
  ]);
  const PAYMENT_LABELS = new Map([
    ['unpaid', ['Unpaid', '']],
    ['pending', ['Pending reconciliation', 'badge-warn']],
    ['due', ['Invoice due (Unpaid)', 'badge-warn']],
    ['paid', ['Paid', 'badge-ok']],
    ['refunded', ['Refunded', 'badge-bad']],
  ]);
  const DELIVERY_LABELS = new Map([
    ['locked', ['Locked', '']],
    ['ready', ['Ready for pickup', 'badge-ok']],
    ['received', ['Received', 'badge-ok']],
    ['blocked', ['Disabled', 'badge-bad']],
  ]);
  const ENTRY_KIND_LABELS = new Map([
    ['invoice', ['Invoice receivable', 'badge-warn']],
    ['settlement', ['Settlement posted', 'badge-ok']],
    ['suspense', ['Unallocated cash', 'badge-warn']],
    ['refund', ['Refund', 'badge-bad']],
    ['void', ['Invoice voided', '']],
    ['release', ['Unallocated release', 'badge-warn']],
  ]);

  const CASE_RE = /^[A-Za-z0-9_-]{1,48}$/;
  const CJK_RE = /[\u3400-\u9fff]/;

  const ERROR_MAP = [
    ['没有这笔订单', 'Order not found.'],
    ['此版本未上架或即将过期', 'This report edition is unavailable or expiring soon.'],
    ['请求号已绑定', 'Request ID is already bound to different order terms.'],
    ['采购授权不匹配', 'Procurement authorization does not match this quote.'],
    ['报价已过期', 'Quote has expired or the report was withdrawn.'],
    ['超出单笔采购额度', 'Amount exceeds your per-order spending limit.'],
    ['仅原采购授权可办理', 'Only the original procurement grant can update this order.'],
    ['订单已处理', 'This order has already been processed.'],
    ['报价收款人发生变化', 'Settlement recipient changed. Please request a new quote.'],
    ['超过当日采购预算', 'Daily procurement budget limit exceeded.'],
    ['未结账单已达上限', 'Open monthly invoice limit reached.'],
    ['此订单尚不可取件', 'This order is not ready for pickup.'],
    ['订单与报告不符', 'Order does not match the stored report.'],
    ['请先取回并核对', 'Pick up and verify this report before confirming receipt.'],
    ['当前请求较多', 'Server is busy. Please retry with the same order.'],
    ['服务暂时不可用', 'Service temporarily unavailable. Please retry with the same order.'],
    ['仅支持同源访问', 'Same-origin access is required.'],
    ['请使用 JSON', 'Invalid JSON request format.'],
    ['登录', 'Session expired or not signed in.'],
    ['权限', 'Insufficient permissions for this action.'],
    ['搜索', 'Search snapshot expired or invalid. Please search again.'],
  ];

  let state = null;
  let lastSessionKey = null;
  let nextOffset = null;
  let selectedOrderId = null;
  let busy = false;
  let activeSearch = null;
  let searchSeq = 0;
  let pendingQuoteKey = null;
  let pendingRequestId = null;
  let activePickup = null;
  let pickupSeq = 0;
  const blobUrls = [];

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function englishOrderTitle(order) {
    const raw = String(order?.title || '').trim();
    if (raw && !CJK_RE.test(raw)) return raw;
    if (order?.sku === 'guardian' || /guardian/i.test(raw)) return 'ME Guardian Report';
    if (order?.sku === 'rillo' || /rillo/i.test(raw)) return 'Rillo Address Activity Report';
    return order?.sku ? `Report (${order.sku})` : 'Risk Passport Report';
  }

  function englishError(rawMsg, status) {
    const msg = String(rawMsg || '').trim();
    if (msg && !CJK_RE.test(msg)) return msg;
    for (const [needle, en] of ERROR_MAP) {
      if (msg.includes(needle)) return en;
    }
    if (status === 401 || status === 403) return 'Session expired or unauthorized. Please sign in again.';
    if (status === 404) return 'Requested record or order was not found.';
    if (status === 409) return 'Request conflicts with current order state. Refresh and try again.';
    if (status === 429) return 'Too many requests. Please wait a moment and retry.';
    return status ? `Request failed (HTTP ${status}). Please retry.` : 'Request failed. Please retry.';
  }

  function revokeBlobs() {
    pickupSeq++;
    for (const url of blobUrls.splice(0)) URL.revokeObjectURL(url);
    activePickup = null;
  }

  const meNetwork = 'eip155:400';
  if (hosted) {
    $('settlement-note').textContent = 'Pay 0.01 RPTEST with x402 on Meta Earth testnet. Sign on your device.';
    $('s-mode').querySelector('option[value="sample"]').remove();
    for (const option of Array.from($('q-rail').options)) {
      if (option.value !== 'x402') option.remove();
    }
  }
  function formatAmount(raw, network = state?.network) {
    const s = String(raw ?? '').trim();
    if (!/^-?\d+$/.test(s)) return '—';
    const neg = s.startsWith('-');
    const val = BigInt(neg ? s.slice(1) : s);
    const whole = val / 1000000n;
    const fracRaw = (val % 1000000n).toString().padStart(6, '0');
    const trimmed = fracRaw.replace(/0+$/, '');
    const frac = trimmed.length >= 2 ? trimmed : fracRaw.slice(0, 2);
    return `${neg ? '-' : ''}${whole.toLocaleString('en-US')}.${frac} ${network === meNetwork ? 'RPTEST' : network === 'eip155:84532' ? 'test USDC' : 'test units'}`;
  }

  function formatUtc(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  }

  function formatNetwork(net) {
    if (!net) return 'Local testnet';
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
      const retryBtn = el('button', 'Retry', 'btn btn-sm');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', retryFn);
      actions.append(retryBtn);
      box.append(actions);
    }
    box.hidden = false;
  }

  function addKv(dl, label, value, mono = false) {
    dl.append(el('dt', label));
    dl.append(el('dd', value ?? '—', mono ? 'mono' : ''));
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
      signal: AbortSignal.timeout(options.timeoutMs || 35000),
      headers: {},
    };
    if (state?.grantId && url !== '/api/commerce') init.headers['X-RP-Grant'] = state.grantId;
    if (options.body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    let response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new Error('Request timed out. Please retry.');
      }
      throw new Error('Network or local server unreachable. Please retry.');
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const err = new Error(englishError(data?.error, response.status));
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

  function triggerJsonDownload(filename, obj) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function syncSearchFields() {
    const sku = $('s-sku').value;
    const mode = $('s-mode').value;
    const live = mode === 'live';
    $('s-addr-wrap').hidden = !(live && sku === 'rillo');
    $('s-hashes-wrap').hidden = !(live && sku === 'guardian');
  }

  function scrollMobileTo(elId) {
    if (window.matchMedia('(max-width: 860px)').matches) {
      $(elId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function setQuotePending(pending) {
    for (const id of ['q-case','q-rail','q-submit']) $(id).disabled = pending;
  }

  function clearSearchResult() {
    searchSeq++;
    // Editing the query may detach a lookup or quote. It cannot release the
    // lock owned by another operation (pickup, receipt, refresh or payment).
    if (busy === 'search' || busy === 'quote') {
      busy = false;
      $('s-submit').disabled = false;
    }
    setQuotePending(false);
    activeSearch = null;
    pendingQuoteKey = null;
    pendingRequestId = null;
    $('search-result-box').hidden = true;
    $('sr-kv').replaceChildren();
  }

  function renderSearchResult() {
    const box = $('search-result-box');
    if (!activeSearch || state?.role !== 'buyer') {
      box.hidden = true;
      return;
    }
    $('sr-source-badge').textContent = activeSearch.source === 'live' ? 'Live testnet' : 'Archived sample';
    const kv = $('sr-kv');
    kv.replaceChildren();
    addKv(kv, 'Protocol', activeSearch.sku === 'guardian' ? 'ME Guardian' : 'Rillo');
    addKv(kv, 'Observed Subject', activeSearch.subject, true);
    addKv(kv, 'Records Found', String(activeSearch.records ?? '—'));
    addKv(kv, 'Quoted Price', formatAmount(activeSearch.amount));
    addKv(kv, 'Snapshot As Of', formatUtc(activeSearch.asOf));
    addKv(kv, 'Search Expires', formatUtc(activeSearch.expiresAt));
    $('q-submit').disabled = busy;
    box.hidden = false;
  }

  function renderSearchPanel() {
    const panel = $('search-panel');
    if (state?.role !== 'buyer') {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    $('s-submit').disabled = busy;
    syncSearchFields();
    renderSearchResult();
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
      const hay = [o.id, o.caseId, englishOrderTitle(o), o.subject, o.reportId, o.tx]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function verifyPickupStillValid() {
    if (!activePickup) return;
    const order = (state?.orders || []).find(o => o.id === activePickup.orderId);
    const valid = Boolean(
      order &&
      (order.delivery === 'ready' || order.delivery === 'received') &&
      order.payment !== 'refunded' &&
      order.status !== 'cancelled' &&
      order.status !== 'expired'
    );
    if (!valid) revokeBlobs();
  }

  function renderOrdersList() {
    const listEl = $('order-list');
    const allOrders = Array.isArray(state?.orders) ? state.orders : [];
    const filtered = getFilteredOrders();

    const moreHint = nextOffset !== null && nextOffset !== undefined ? ' (more available)' : '';
    $('orders-count').textContent = `Loaded ${allOrders.length}${moreHint} · Showing ${filtered.length}`;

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
      listEl.append(el('div', allOrders.length ? 'No orders match the current filters.' : 'No orders yet.', 'empty-state'));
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
        el('span', `${englishOrderTitle(order)} · ${order.caseId}`, 'order-item-title'),
        el('span', formatAmount(order.amount, order.network), 'order-item-amount')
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
        }
      });
      listEl.append(btn);
    }
  }

  function renderPaymentGuide(order) {
    const guide = $('payment-guide');
    guide.replaceChildren();
    if (state.role !== 'buyer' || order.delivery === 'blocked') {
      guide.hidden = true;
      return;
    }

    if (order.status === 'accepted' && order.rail === 'invoice' && order.payment === 'due') {
      guide.append(
        el('strong', 'Monthly Invoice · Unpaid'),
        document.createTextNode('Recorded as an unpaid monthly receivable. Authorized readers can pick up the report now; finance settles monthly.')
      );
      guide.hidden = false;
      return;
    }

    if (order.status === 'accepted' && order.rail === 'x402') {
      if (order.payment === 'unpaid') {
        const hasSearch = Boolean(order.search);
        const cmd = hosted ? `node deploy/harbor/me-buyer.mjs pay ${order.id} /path/to/quote.json` : hasSearch
          ? `npm run commerce -- pay-order ${order.id} tmp/${order.id} /path/to/quote.json`
          : `npm run commerce -- pay-order ${order.id} tmp/${order.id}`;
        const leadText = hasSearch
          ? 'Save quote.json and review the address, amount and order ID before running this command in your payment client.'
          : 'Review the order and run this command in your payment client.';
        guide.append(
          el('strong', 'External x402 Settlement Required'),
          document.createTextNode(leadText),
          el('code', cmd, 'cmd-block'),
          document.createTextNode('After settlement completes, click Refresh.')
        );
        guide.hidden = false;
        return;
      }
      if (order.payment === 'pending') {
        guide.append(
          el('strong', 'Settlement Pending Reconciliation'),
          document.createTextNode('Payment submission is being reconciled on-chain. Wait and click Refresh. Do not submit another payment.')
        );
        guide.hidden = false;
        return;
      }
    }

    if (order.status === 'accepted' && order.rail === 'direct' && (order.payment === 'unpaid' || order.payment === 'pending')) {
      guide.append(
        el('strong', 'External Direct Transfer (Base Sepolia)'),
        document.createTextNode(`Send ${formatAmount(order.amount, order.network)} on Base Sepolia externally and have treasury post reconciliation.`)
      );
      const dl = el('dl', null, 'kv-grid');
      if (order.payTo) addKv(dl, 'Pay To', order.payTo, true);
      if (order.payer) addKv(dl, 'Authorized Payer', order.payer, true);
      addKv(dl, 'Network', 'Base Sepolia');
      guide.append(dl);
      guide.hidden = false;
      return;
    }

    guide.hidden = true;
  }

  function renderPickupBox(order) {
    const box = $('pickup-box');
    box.replaceChildren();
    if (!activePickup || activePickup.orderId !== order.id) {
      box.hidden = true;
      return;
    }

    box.append(
      el('p', 'Server verified package integrity. Save the HTML report, A4 PDF, and signed manifest together for offline verification.')
    );

    const links = el('div', null, 'pickup-links');
    const base = order.search
      ? (order.sku === 'guardian' ? 'guardian' : 'rillo')
      : '指定地址风险护照';

    const openHtml = el('a', 'Open Interactive Report ↗', 'btn btn-sm btn-primary');
    openHtml.href = activePickup.htmlUrl;
    openHtml.target = '_blank';
    openHtml.rel = 'noopener';

    const dlHtml = el('a', 'Download HTML', 'btn btn-sm');
    dlHtml.href = activePickup.htmlUrl;
    dlHtml.download = `${base}.html`;

    const dlPdf = el('a', 'Download A4 PDF', 'btn btn-sm');
    dlPdf.href = activePickup.pdfUrl;
    dlPdf.download = `${base}.pdf`;

    const dlManifest = el('a', 'Download Signed Manifest', 'btn btn-sm');
    dlManifest.href = activePickup.manifestUrl;
    dlManifest.download = 'manifest.json';

    links.append(openHtml, dlHtml, dlPdf, dlManifest);

    if (activePickup.reportUrl) {
      const dlReport = el('a', 'Download Report JSON', 'btn btn-sm');
      dlReport.href = activePickup.reportUrl;
      dlReport.download = 'report.json';
      links.append(dlReport);
    }

    box.append(links);

    const digest = activePickup.manifest?.receiptDigest;
    if (digest && !activePickup.acked && order.delivery !== 'received' &&
        (state.role === 'buyer' || state.role === 'reader')) {
      const ackWrap = el('div', null, 'pickup-links');
      const ackBtn = el('button', 'Confirm Receipt', 'btn btn-sm btn-primary');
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
    $('detail-role-note').textContent = state.role === 'finance' ? 'Read-only finance view' : '';

    const filtered = getFilteredOrders();
    const order = filtered.find(o => o.id === selectedOrderId);
    if (!order) {
      empty.textContent = (state?.orders?.length && !filtered.length)
        ? 'No orders match the current filters.'
        : 'Select an order on the left to review details, confirm, or pick up files.';
      empty.hidden = false;
      detail.hidden = true;
      return;
    }

    empty.hidden = true;
    detail.hidden = false;

    const kv = $('detail-kv');
    kv.replaceChildren();
    addKv(kv, 'Case ID', order.caseId, true);
    addKv(kv, 'Report', englishOrderTitle(order));
    addKv(kv, 'Amount', formatAmount(order.amount, order.network));
    addKv(kv, 'Payment network', formatNetwork(order.network));
    addKv(kv, 'Settlement Rail', RAIL_LABELS.get(order.rail) || order.rail);
    addKvNode(kv, 'Order Status', makeBadge(STATUS_LABELS, order.status));
    addKvNode(kv, 'Payment Status', makeBadge(PAYMENT_LABELS, order.payment));
    addKvNode(kv, 'Delivery Status', makeBadge(DELIVERY_LABELS, order.delivery));
    if (order.subject) addKv(kv, 'Observed Subject', order.subject, true);
    if (order.search && typeof order.search === 'object') {
      const srcLabel = order.search.source === 'live' ? 'Live testnet' : 'Archived sample';
      addKv(kv, 'Data Source', `${srcLabel} (${order.search.records ?? '—'} records)`);
      if (order.search.asOf) addKv(kv, 'Snapshot As Of', formatUtc(order.search.asOf));
    }
    addKv(kv, order.status === 'accepted' ? 'Order Time' : 'Created', formatUtc(order.createdAt));
    if (order.status === 'quoted' && order.expiresAt) {
      addKv(kv, 'Quote Expires', formatUtc(order.expiresAt));
    }

    const techKv = $('detail-tech-kv');
    techKv.replaceChildren();
    addKv(techKv, 'Order ID', order.id, true);
    addKv(techKv, 'SKU', order.sku, true);
    addKv(techKv, 'Report ID', order.reportId, true);
    addKv(techKv, 'Signed Revision', String(order.revision ?? '—'));
    if (order.payTo) addKv(techKv, 'Pay To', order.payTo, true);
    if (order.payer) addKv(techKv, 'Authorized Payer', order.payer, true);
    if (order.tx) addKv(techKv, 'Settlement Tx', order.tx, true);
    if (Array.isArray(order.search?.hashes) && order.search.hashes.length) {
      addKv(techKv, 'Requested Hashes', order.search.hashes.join(', '), true);
    }

    renderPaymentGuide(order);

    const actions = $('detail-actions');
    actions.replaceChildren();

    if (state.role === 'buyer' && order.status === 'quoted') {
      if (order.delivery !== 'blocked') {
        const acceptBtn = el('button', 'Confirm Order', 'btn btn-primary');
        acceptBtn.type = 'button';
        acceptBtn.disabled = busy;
        acceptBtn.addEventListener('click', () => {
          const msg = order.rail === 'invoice'
            ? 'Order confirmed on monthly invoice (unpaid receivable).'
            : `Order confirmed. Pay ${formatAmount(order.amount, order.network)} on ${formatNetwork(order.network)}, then click Refresh.`;
          void runOrderAction(order.id, 'accept', {}, msg, order.rail === 'invoice' ? 'ok' : 'warn');
        });
        actions.append(acceptBtn);
      } else {
        actions.append(el('span', 'Original artifact is disabled; this quote cannot be confirmed.', 'panel-note'));
      }

      const cancelBtn = el('button', 'Cancel Quote', 'btn btn-danger');
      cancelBtn.type = 'button';
      cancelBtn.disabled = busy;
      cancelBtn.addEventListener('click', () => {
        void runOrderAction(order.id, 'cancel', {}, 'Quote cancelled.', 'ok');
      });
      actions.append(cancelBtn);
    }

    if (state.role === 'buyer' && (order.status === 'quoted' || order.status === 'accepted')) {
      const quoteBtn = el('button', 'Download Signed Quote (quote.json)', 'btn');
      quoteBtn.type = 'button';
      quoteBtn.disabled = busy;
      quoteBtn.addEventListener('click', () => void runDownloadQuote(order, quoteBtn));
      actions.append(quoteBtn);
    }

    if ((state.role === 'buyer' || state.role === 'reader') &&
        (order.delivery === 'ready' || order.delivery === 'received') &&
        order.payment !== 'refunded') {
      const label = order.delivery === 'received' ? 'Pick Up Again' : 'Pick Up Verified Package';
      const pickupBtn = el('button', label, 'btn btn-primary');
      pickupBtn.type = 'button';
      pickupBtn.disabled = busy;
      pickupBtn.addEventListener('click', () => void runPickup(order));
      actions.append(pickupBtn);
    }

    if (!actions.childNodes.length) {
      let note = 'No actions available for this order state.';
      if (state.role === 'finance') note = 'Finance role is read-only.';
      actions.append(el('span', note, 'panel-note'));
    }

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
        el('td', formatAmount(item.amount, item.network)),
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
    $('meta-org').textContent = `Org: ${state.org || '—'}`;
    $('meta-role').textContent = ROLE_LABELS.get(state.role) || state.role;
    $('meta-network').textContent = formatNetwork(state.network);
    $('btn-refresh').disabled = busy;

    verifyPickupStillValid();
    renderSearchPanel();
    renderOrdersList();
    renderOrderDetail();
    renderEntries();
  }

  const scopeOf = data => JSON.stringify([data.org, data.role, data.grantId]);

  function clearInstitution() {
    revokeBlobs();
    clearSearchResult();
    selectedOrderId = null;
    for (const id of ['order-list','entries-tbody','detail-kv','detail-tech-kv','detail-actions','payment-guide','pickup-box']) {
      $(id).replaceChildren();
    }
    for (const id of ['filter-status','filter-payment','filter-delivery','filter-search','s-address','s-hashes','q-case']) {
      $(id).value = '';
    }
    $('pickup-box').hidden = true;
  }

  function handleAuthLoss(message, isServiceDown = false) {
    clearInstitution();
    state = null;
    lastSessionKey = null;
    nextOffset = null;
    selectedOrderId = null;
    $('app-body').hidden = true;
    $('session-meta').hidden = true;
    if (hosted) {
      $('auth-gate').querySelector('h2').textContent = 'Institution sign-in';
      $('auth-reason').textContent = isServiceDown ? 'Service temporarily unavailable. Please try again.' : 'Use a one-time code from your institution. It expires in 90 seconds.';
      for (const id of ['auth-hint', 'auth-cmd', 'auth-extra']) $(id).hidden = true;
      $('hosted-session').hidden = isServiceDown;
    } else if (isServiceDown) {
      $('auth-reason').textContent = 'Local commerce service is not running yet.';
      $('auth-hint').textContent = 'Start the commerce service from your project directory per README:';
      $('auth-cmd').textContent = 'npm run commerce -- start';
      $('auth-extra').hidden = true;
    } else {
      $('auth-reason').textContent = englishError(message, 401);
      $('auth-hint').textContent = 'Start an authenticated local English session from your project root:';
      $('auth-cmd').textContent = 'npm run commerce -- open buyer en';
      $('auth-extra').hidden = false;
    }
    $('auth-gate').hidden = false;
    setBanner('');
  }

  async function loadCommerce(silentBanner = false) {
    if (busy) return false;
    busy = true;
    $('btn-refresh').disabled = true;
    if (!silentBanner) setBanner('Refreshing orders and session state…');
    try {
      const data = await apiJson('/api/commerce');
      const sessionKey = scopeOf(data);
      const changed = lastSessionKey !== null && lastSessionKey !== sessionKey;
      if (changed) clearInstitution();
      // A selected order may be on page two. Check it with the same grant
      // before replacing the board, so a stale row can never restore a download.
      if (selectedOrderId && data.nextOffset !== null && !data.orders.some(o => o.id === selectedOrderId)) {
        const selected = await apiJson(`/api/commerce/orders/${selectedOrderId}/status`, {method:'POST',body:{}});
        if (selected.order?.id === selectedOrderId) data.orders.push(selected.order);
      }
      lastSessionKey = sessionKey;
      if (hosted && data.network !== meNetwork) throw new Error('Unexpected settlement network. Checkout unavailable.');
      state = data;
      nextOffset = Number.isInteger(data.nextOffset) ? data.nextOffset : null;
      busy = false;
      renderAll();
      if (changed) setBanner('Session changed. Check the current institution and role.', 'warn');
      else if (!silentBanner) setBanner('');
      return !changed;
    } catch (err) {
      busy = false;
      $('btn-refresh').disabled = false;
      if (err.status === 401 || err.status === 403) {
        handleAuthLoss(err.message, false);
      } else if (err.status === 503 && !state) {
        handleAuthLoss(err.message, true);
      } else {
        setBanner(err.message || 'Failed to load workbench data.', 'err', () => void loadCommerce(false));
      }
      return false;
    }
  }

  async function loadMoreOrders() {
    if (busy || nextOffset === null || !state) return;
    busy = true;
    $('btn-load-more').disabled = true;
    setBanner('Loading more orders…');
    try {
      const data = await apiJson(`/api/commerce?offset=${encodeURIComponent(String(nextOffset))}`);
      if (scopeOf(data) !== lastSessionKey) {
        busy = false;
        handleAuthLoss('Your institutional session changed. Check your session before continuing.');
        return;
      }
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
      nextOffset = Number.isInteger(data.nextOffset) ? data.nextOffset : null;
      busy = false;
      renderAll();
      setBanner('');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else {
        $('btn-load-more').disabled = false;
        setBanner(err.message || 'Failed to load more orders.', 'err', () => void loadMoreOrders());
      }
    }
  }

  async function runDownloadQuote(order, btn) {
    if (busy || state?.role !== 'buyer') return;
    const targetId = order.id;
    busy = true;
    if (btn) btn.disabled = true;
    setBanner('Retrieving signed quote…');
    try {
      const data = await apiJson(`/api/commerce/orders/${encodeURIComponent(targetId)}/status`, {
        method: 'POST',
        body: {},
      });
      busy = false;
      if (selectedOrderId !== targetId) {
        renderOrderDetail();
        return;
      }
      if (!data?.quote || typeof data.quote !== 'object') {
        throw new Error('Signed quote is unavailable for this order.');
      }
      triggerJsonDownload('quote.json', data.quote);
      renderOrderDetail();
      setBanner('Downloaded signed quote.json for external payment or independent verification.', 'ok');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else {
        renderOrderDetail();
        setBanner(err.message || 'Failed to download signed quote.', 'err', () => void runDownloadQuote(order));
      }
    }
  }

  async function runOrderAction(orderId, action, body, successMsg, tone = 'ok') {
    if (busy) return;
    busy = true;
    renderOrderDetail();
    setBanner('Submitting order update…');
    try {
      await apiJson(`/api/commerce/orders/${encodeURIComponent(orderId)}/${action}`, {
        method: 'POST',
        body,
      });
      busy = false;
      const ok = await loadCommerce(true);
      if (ok) setBanner(successMsg, tone);
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else {
        renderOrderDetail();
        setBanner(err.message || 'Action failed. Please retry.', 'err');
      }
    }
  }

  async function runPickup(order) {
    if (busy) return;
    const seq = ++pickupSeq;
    busy = true;
    renderOrderDetail();
    setBanner('Retrieving and verifying delivery package…');
    try {
      const data = await apiJson(`/api/commerce/orders/${encodeURIComponent(order.id)}/pickup`, {
        method: 'POST',
        body: {},
      });
      if (seq !== pickupSeq || selectedOrderId !== order.id) {
        busy = false;
        renderOrderDetail();
        return;
      }
      if (data?.manifest?.quote?.value?.id !== order.id ||
          data?.manifest?.delivery?.value?.orderId !== order.id ||
          (order.search && (data.manifest.quote.value.search?.searchId !== order.search.searchId ||
            data.manifest.issuance?.value?.orderId !== order.id))) {
        throw new Error('Delivery does not match the selected order.');
      }
      if (!data?.verified || typeof data.html !== 'string' || typeof data.pdf !== 'string' || !data.manifest) {
        throw new Error('Server did not return a verified delivery package.');
      }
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
      activePickup = { orderId: order.id, htmlUrl, pdfUrl, manifestUrl, reportUrl, manifest: data.manifest, acked: false };

      busy = false;
      const ok = await loadCommerce(true);
      if (ok && activePickup?.orderId === order.id && selectedOrderId === order.id) {
        setBanner('Package verified and ready to download.', 'ok');
        scrollMobileTo('pickup-box');
      }
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else {
        renderOrderDetail();
        setBanner(err.message || 'Pickup failed. Please retry.', 'err', () => void runPickup(order));
      }
    }
  }

  async function runAck(orderId, receiptDigest) {
    if (busy) return;
    busy = true;
    renderOrderDetail();
    setBanner('Confirming receipt…');
    try {
      await apiJson(`/api/commerce/orders/${encodeURIComponent(orderId)}/ack`, {
        method: 'POST',
        body: { receiptDigest },
      });
      if (activePickup && activePickup.orderId === orderId && activePickup.manifest?.receiptDigest === receiptDigest) {
        activePickup.acked = true;
      }
      busy = false;
      const ok = await loadCommerce(true);
      if (ok) setBanner('Receipt confirmed.', 'ok');
    } catch (err) {
      busy = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else {
        renderOrderDetail();
        setBanner(err.message || 'Receipt confirmation failed.', 'err');
      }
    }
  }

  $('search-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || state?.role !== 'buyer') return;

    const sku = $('s-sku').value;
    const mode = $('s-mode').value;
    const body = { sku };

    if (mode === 'sample') {
      body.sample = sku === 'guardian' ? 'guardian' : 'agent';
    } else if (sku === 'rillo') {
      const address = $('s-address').value.trim();
      if (!address) {
        setBanner('Enter a ME Hub testnet address (me1...).', 'err');
        return;
      }
      body.address = address;
    } else {
      const hashes = $('s-hashes').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (!hashes.length || hashes.length > 20) {
        setBanner('Enter between 1 and 20 transaction hashes, one per line.', 'err');
        return;
      }
      body.hashes = hashes;
    }

    const seq = ++searchSeq;
    busy = 'search';
    $('s-submit').disabled = true;
    setBanner(mode === 'live' ? 'Searching Meta Earth testnet records…' : 'Loading archived testnet sample…');
    try {
      const data = await apiJson('/api/commerce/search', { method: 'POST', body, timeoutMs: 210000 });
      if (seq !== searchSeq) return;
      activeSearch = data;
      pendingQuoteKey = null;
      pendingRequestId = null;
      busy = false;
      $('s-submit').disabled = false;
      renderSearchResult();
      setBanner(`Search snapshot ready (${data.records} records). Enter a Case ID to request a quote.`, 'ok');
    } catch (err) {
      if (seq !== searchSeq) return;
      busy = false;
      $('s-submit').disabled = false;
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else setBanner(err.message || 'Search failed. Please retry.', 'err');
    }
  });

  $('quote-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || state?.role !== 'buyer' || !activeSearch?.searchId) return;

    const caseId = $('q-case').value.trim();
    const rail = $('q-rail').value;
    const sku = activeSearch.sku;
    const searchId = activeSearch.searchId;

    if (!CASE_RE.test(caseId)) {
      setBanner('Case ID must be 1–48 ASCII letters, numbers, hyphens, or underscores.', 'err');
      return;
    }

    const key = `${caseId}|${sku}|${rail}|${searchId}`;
    if (pendingQuoteKey !== key || !pendingRequestId) {
      pendingQuoteKey = key;
      pendingRequestId = crypto.randomUUID();
    }

    const seq = searchSeq;
    busy = 'quote';
    setQuotePending(true);
    setBanner('Creating signed quote…');
    try {
      const data = await apiJson('/api/commerce/quotes', {
        method: 'POST',
        body: { caseId, requestId: pendingRequestId, sku, rail, searchId },
      });
      // A late response is still recoverable in Orders. Never change a newer draft.
      if (seq !== searchSeq || activeSearch?.searchId !== searchId) return;
      clearSearchResult();
      $('q-case').value = '';
      const newId = data?.order?.id || null;
      busy = false;
      const ok = await loadCommerce(true);
      if (newId && ok) {
        $('filter-status').value = '';
        $('filter-payment').value = '';
        $('filter-delivery').value = '';
        $('filter-search').value = '';
        selectedOrderId = newId;
        revokeBlobs();
        renderOrdersList();
        renderOrderDetail();
        scrollMobileTo('order-detail');
      }
      if (ok) setBanner(`Quote created for case ${caseId}. Review the terms and click Confirm Order to proceed.`, 'ok');
    } catch (err) {
      if (seq !== searchSeq || activeSearch?.searchId !== searchId) return;
      busy = false;
      setQuotePending(false);
      if (err.status === 401 || err.status === 403) handleAuthLoss(err.message);
      else setBanner(`${err.message || 'Quote request failed.'} (Retrying reuses the same request ID.)`, 'err');
    }
  });

  for (const id of ['s-sku', 's-mode', 's-address', 's-hashes']) {
    $(id).addEventListener('input', () => {
      syncSearchFields();
      clearSearchResult();
      if (!busy) setBanner('');
    });
  }
  $('s-clear').addEventListener('click', () => {
    $('s-address').value = '';
    $('s-hashes').value = '';
    clearSearchResult();
    setBanner('');
  });
  for (const id of ['q-case', 'q-rail']) {
    $(id).addEventListener('input', () => {
      pendingQuoteKey = null;
      pendingRequestId = null;
    });
  }
  for (const id of ['filter-status', 'filter-payment', 'filter-delivery', 'filter-search']) {
    $(id).addEventListener('input', () => {
      renderOrdersList();
      renderOrderDetail();
    });
  }

  $('btn-load-more').addEventListener('click', () => void loadMoreOrders());
  $('btn-refresh').addEventListener('click', () => void loadCommerce(false));
  $('btn-retry-auth').addEventListener('click', () => void loadCommerce(false));

  if (hosted) $('hosted-session').addEventListener('submit', async event => {
    event.preventDefault();
    const input = $('login-code');
    const code = input.value.trim();
    input.value = '';
    if (!/^[a-f0-9]{64}$/.test(code)) {
      $('auth-reason').textContent = 'Enter a valid one-time code.';
      return;
    }
    try {
      const res = await fetch('/session/open', {method: 'POST', redirect: 'error',
        headers: {Authorization: 'Bearer ' + code}, signal: AbortSignal.timeout(15000)});
      if (res.status !== 204) throw Error();
      await loadCommerce(false);
    } catch {
      $('auth-reason').textContent = 'Sign-in failed. Request a fresh code and try again.';
    }
  });
  window.addEventListener('beforeunload', revokeBlobs);

  syncSearchFields();
  void loadCommerce(false);
})();
