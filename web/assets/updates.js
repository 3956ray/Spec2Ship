'use strict';

(() => {
  const REPORT_STATE_LABELS = new Map([
    ['active', ['当前有效', 'badge-ok']],
    ['superseded', ['已有新版', 'badge-warn']],
    ['revoked', ['已撤销', 'badge-bad']],
    ['expired', ['已过期', 'badge-bad']],
    ['unverified', ['待核实', 'badge-warn']],
  ]);

  const ALERT_KIND_LABELS = new Map([
    ['correction', ['报告更正', 'badge-ok']],
    ['refresh', ['观察期更新', 'badge-warn']],
    ['revoked', ['报告撤销', 'badge-bad']],
  ]);

  const MONITOR_STATE_LABELS = new Map([
    ['watching', ['监测中', 'badge-ok']],
    ['catching-up', ['正在追赶', 'badge-warn']],
    ['retrying', ['重试中', 'badge-warn']],
    ['paused', ['已暂停', 'badge-warn']],
    ['stale', ['数据延迟', 'badge-warn']],
  ]);

  const MONITOR_WARNINGS = new Map([
    ['catching-up', '正在追赶最新区块，稍后同步最新变化。'],
    ['retrying', '节点读取重试中，当前非实时数据；原报告状态独立展示。'],
    ['paused', '链上监测已暂停，当前非实时数据；原报告状态独立展示。'],
    ['stale', '链上监测存在延迟，当前非实时数据；原报告状态独立展示。'],
  ]);

  function formatScore(s) {
    if (!s || ((s.points === null || s.points === undefined) && !s.grade)) return '未评分';
    const parts = [];
    if (s.points !== null && s.points !== undefined) parts.push(`${s.points} 分`);
    if (s.grade) parts.push(`${s.grade} 级`);
    return parts.join(' ');
  }

  function scoreDiffers(a, b) {
    if (!a && !b) return false;
    return (a?.points ?? null) !== (b?.points ?? null) || (a?.grade ?? null) !== (b?.grade ?? null);
  }

  window.CommerceUpdates = function createUpdatesController(host) {
    const {
      $, el, apiJson, formatUtc, formatTestUsdc, setBanner,
      revokeBlobs, onAuthLoss, onSelectOrder, onSelectOrderForce,
      onReloadOrders, onBackgroundSync, onPickupPayload,
      getActivePickup, bumpPickupSeq, getPickupSeq,
    } = host;

    let statusOrderId = null;
    let statusSeq = 0;
    let currentStatus = null; // { orderId, loading, error, value }
    let refreshTimer = null;
    let expiryTimer = null;
    let retryTimer = null;

    let renewKey = null;
    let renewRequestId = null;
    let actionLock = false;

    let alertsData = { items: [], more: false };
    let alertsSeq = 0;

    let watchSource = null;
    let pollTimer = null;
    let activeSessionKey = null;

    function clearRefreshAndRetry() {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    }

    function clearAllStatusTimers() {
      clearRefreshAndRetry();
      if (expiryTimer) {
        clearTimeout(expiryTimer);
        expiryTimer = null;
      }
    }

    function stopWatch() {
      if (watchSource) {
        watchSource.close();
        watchSource = null;
      }
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function resetAll() {
      statusSeq++;
      alertsSeq++;
      clearAllStatusTimers();
      stopWatch();
      statusOrderId = null;
      currentStatus = null;
      renewKey = null;
      renewRequestId = null;
      actionLock = false;
      alertsData = { items: [], more: false };
      activeSessionKey = null;
      const panel = $('alerts-panel');
      if (panel) panel.hidden = true;
      const card = $('report-status-card');
      if (card) {
        card.replaceChildren();
        card.hidden = true;
      }
    }

    function clearOrderStatus() {
      statusSeq++;
      clearAllStatusTimers();
      statusOrderId = null;
      currentStatus = null;
      renewKey = null;
      renewRequestId = null;
      const card = $('report-status-card');
      if (card) {
        card.replaceChildren();
        card.hidden = true;
      }
    }

    function isEligibleOrder(order, role) {
      return Boolean(order && (role === 'buyer' || role === 'reader') && (order.payment === 'paid' || order.payment === 'due'));
    }

    function getStatusFor(orderId) {
      if (!currentStatus || currentStatus.orderId !== orderId) return null;
      return currentStatus;
    }

    function isMatchingReplacement(pickup, orderId, val) {
      if (!pickup || pickup.orderId !== orderId || !val) return false;
      const included = val.includedEdition;
      if (included === null || included === undefined) return false;
      const ed = pickup.manifest?.delivery?.value?.edition;
      return ed !== undefined && ed !== null && Number(ed) === Number(included);
    }

    function canPickupOriginal(order) {
      if (!order || (order.delivery !== 'ready' && order.delivery !== 'received')) return false;
      const st = getStatusFor(order.id);
      if (!st || st.error || !st.value) return false;
      if (Date.parse(st.value.validThrough) <= Date.now()) return false;
      const v = st.value;
      if (v.originalAvailable === false) return false;
      if (v.state === 'active') return true;
      if (v.state === 'superseded') {
        return v.includedEdition === null || v.includedEdition === undefined;
      }
      return false;
    }

    function isSuperseded(order) {
      const st = getStatusFor(order?.id);
      return Boolean(st?.value?.state === 'superseded');
    }

    function enforcePickupPolicy(orderId, val) {
      const pickup = getActivePickup();
      if (!pickup || pickup.orderId !== orderId) return;
      if (isMatchingReplacement(pickup, orderId, val)) return;
      if (!val || val.originalAvailable === false ||
          val.state === 'revoked' || val.state === 'expired' || val.state === 'unverified' ||
          (val.state === 'superseded' && val.includedEdition !== null && val.includedEdition !== undefined)) {
        revokeBlobs();
      }
    }

    function scheduleAutoRetry(order) {
      if (retryTimer) return;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (statusOrderId === order.id && isEligibleOrder(host.getSelectedOrder(), host.getRole())) {
          void fetchReportStatus(order, true);
        }
      }, 6000);
    }

    function expireCurrentStatus(order) {
      if (expiryTimer) {
        clearTimeout(expiryTimer);
        expiryTimer = null;
      }
      revokeBlobs();
      currentStatus = {
        orderId: order.id,
        loading: false,
        error: '报告状态已过有效期，正在重新核实…',
        value: null,
      };
      host.onStatusChanged();
      scheduleAutoRetry(order);
    }

    function scheduleStatusTimers(order, validThroughIso) {
      clearAllStatusTimers();
      const target = Date.parse(validThroughIso);
      if (Number.isNaN(target)) return;
      const remaining = target - Date.now();
      if (remaining <= 0) {
        expireCurrentStatus(order);
        return;
      }

      const preDelay = Math.max(1000, Math.min(remaining - 5000, 3600000));
      refreshTimer = setTimeout(() => {
        if (statusOrderId === order.id) void fetchReportStatus(order, true);
      }, preDelay);

      expiryTimer = setTimeout(() => {
        if (statusOrderId === order.id && currentStatus?.value?.validThrough === validThroughIso) {
          expireCurrentStatus(order);
        }
      }, Math.min(remaining + 50, 3600000));
    }

    async function fetchReportStatus(order, silent = false) {
      const role = host.getRole();
      if (!isEligibleOrder(order, role)) {
        clearOrderStatus();
        return;
      }
      const switching = statusOrderId !== order.id;
      statusOrderId = order.id;
      const seq = ++statusSeq;

      if (switching) {
        clearAllStatusTimers();
      } else {
        // Preserve existing hard expiryTimer during manual/background refresh
        clearRefreshAndRetry();
      }

      if (!silent) {
        const existingVal = (!switching && currentStatus?.value && Date.parse(currentStatus.value.validThrough) > Date.now())
          ? currentStatus.value
          : null;
        currentStatus = {
          orderId: order.id,
          loading: true,
          error: null,
          value: existingVal,
        };
        host.onStatusChanged();
      }

      const nonce = crypto.randomUUID();
      try {
        const data = await apiJson(`/api/commerce/orders/${encodeURIComponent(order.id)}/report-status`, {
          method: 'POST',
          body: { nonce },
          timeoutMs: 10000,
        });
        if (seq !== statusSeq || statusOrderId !== order.id) return;
        const val = data?.value;
        if (!val || val.nonce !== nonce || val.orderId !== order.id) {
          throw new Error('报告状态响应校验未通过，正在重试。');
        }
        const validMs = Date.parse(val.validThrough);
        if (Number.isNaN(validMs) || validMs <= Date.now()) {
          throw new Error('返回的报告状态已过有效期，正在重试。');
        }
        enforcePickupPolicy(order.id, val);
        if (val.state === 'revoked') {
          setBanner(val.reason ? `报告已撤销：${val.reason}` : '该系列报告已撤销，请停止使用。', 'err');
        }
        currentStatus = { orderId: order.id, loading: false, error: null, value: val };
        scheduleStatusTimers(order, val.validThrough);
        host.onStatusChanged();
      } catch (err) {
        if (seq !== statusSeq || statusOrderId !== order.id) return;
        if (err.status === 401 || err.status === 403) {
          onAuthLoss(err.message);
          return;
        }
        const stillValid = currentStatus?.value && Date.parse(currentStatus.value.validThrough) > Date.now();
        if (!stillValid) {
          revokeBlobs();
          currentStatus = { orderId: order.id, loading: false, error: err.message || '报告状态查询失败，稍后自动重试。', value: null };
        } else {
          currentStatus = { ...currentStatus, loading: false };
        }
        host.onStatusChanged();
        scheduleAutoRetry(order);
      }
    }

    async function runReplacement(order, edition, btn) {
      if (actionLock || host.isBusy()) return;
      actionLock = true;
      if (btn) btn.disabled = true;
      const pSeq = bumpPickupSeq();
      host.setBusy(true);
      setBanner(`正在免费领取更正版 V${edition}…`);
      try {
        const data = await apiJson(`/api/commerce/orders/${encodeURIComponent(order.id)}/replacement`, {
          method: 'POST',
          body: { edition },
        });
        if (pSeq !== getPickupSeq() || host.getSelectedOrder()?.id !== order.id) {
          actionLock = false;
          host.setBusy(false);
          return;
        }
        if (!data?.verified || typeof data.html !== 'string' || typeof data.pdf !== 'string' || !data.manifest) {
          throw new Error('服务端未返回已复核的更正版交付包。');
        }
        onPickupPayload(order.id, data, true);
        actionLock = false;
        host.setBusy(false);
        await onReloadOrders(true);
        setBanner(`更正版 V${edition} 已领取，服务端已复核本次文件匹配。`, 'ok');
      } catch (err) {
        actionLock = false;
        host.setBusy(false);
        if (err.status === 401 || err.status === 403) {
          onAuthLoss(err.message);
        } else {
          setBanner(err.message || '领取更正版失败，请重试。', 'err');
        }
      }
    }

    async function runRenew(order, edition, rail, btn) {
      if (actionLock || host.isBusy() || host.getRole() !== 'buyer') return;
      actionLock = true;
      if (btn) btn.disabled = true;
      const key = `${order.id}|${edition}|${rail}`;
      if (renewKey !== key || !renewRequestId) {
        renewKey = key;
        renewRequestId = crypto.randomUUID();
      }
      host.setBusy(true);
      setBanner(`正在获取新版 V${edition} 报价…`);
      try {
        const data = await apiJson(`/api/commerce/orders/${encodeURIComponent(order.id)}/renew`, {
          method: 'POST',
          body: { edition, requestId: renewRequestId, rail },
        });
        renewKey = null;
        renewRequestId = null;
        actionLock = false;
        host.setBusy(false);
        const newId = data?.order?.id || null;
        await onReloadOrders(true);
        if (newId) onSelectOrderForce(newId);
        setBanner(`已获取新版 V${edition} 报价，请核对后决定是否确认下单（不会自动扣费）。`, 'ok');
      } catch (err) {
        actionLock = false;
        host.setBusy(false);
        if (err.status === 401 || err.status === 403) {
          onAuthLoss(err.message);
        } else {
          setBanner(`${err.message || '获取新版报价失败'}（再次点击将复用原请求号）`, 'err');
        }
      }
    }

    function renderStatusCard(order) {
      const card = $('report-status-card');
      card.replaceChildren();
      const role = host.getRole();
      if (!isEligibleOrder(order, role)) {
        card.hidden = true;
        return;
      }

      card.hidden = false;
      const st = getStatusFor(order.id);
      const validVal = st?.value && Date.parse(st.value.validThrough) > Date.now() ? st.value : null;

      const head = el('div', null, 'status-card-head');
      const titleWrap = el('div', null, 'status-card-title');
      titleWrap.append(el('span', '报告实时状态'));

      if (validVal) {
        const entry = REPORT_STATE_LABELS.get(validVal.state);
        const lbl = entry ? entry[0] : validVal.state;
        const cls = entry ? `badge ${entry[1]}` : 'badge';
        titleWrap.append(el('span', lbl, cls));
      } else if (st?.loading) {
        titleWrap.append(el('span', '查询中…', 'badge'));
      } else if (st?.error) {
        titleWrap.append(el('span', '待核实', 'badge badge-warn'));
      }

      const refreshBtn = el('button', '刷新状态', 'btn btn-sm');
      refreshBtn.type = 'button';
      refreshBtn.disabled = Boolean(st?.loading || host.isBusy() || actionLock);
      refreshBtn.addEventListener('click', () => void fetchReportStatus(order, false));

      head.append(titleWrap, refreshBtn);
      card.append(head);

      if (st?.loading && !validVal) {
        card.append(el('p', '正在查询最新状态…', 'status-card-note'));
        return;
      }
      if (!validVal) {
        if (st?.error) card.append(el('p', st.error, 'status-card-reason'));
        return;
      }

      const v = validVal;
      const meta = el('div', null, 'status-card-meta');
      const verText = v.latestEdition && v.latestEdition !== v.edition
        ? `原购 V${v.edition} / 最新 V${v.latestEdition}`
        : `原购 V${v.edition}`;
      meta.append(
        el('span', verText),
        el('span', `查询时间：${formatUtc(v.asOf)}`)
      );
      if (v.expiresAt) {
        meta.append(el('span', `原件到期：${formatUtc(v.expiresAt)}`));
      }
      card.append(meta);

      if (v.reason) {
        card.append(el('p', v.reason, 'status-card-reason'));
      }

      if (v.state !== 'revoked') {
        if (scoreDiffers(v.score, v.latestScore)) {
          card.append(el('p', `分数变化：${formatScore(v.score)} → ${formatScore(v.latestScore)}`, 'status-card-score'));
        } else if (v.latestScore || v.score) {
          card.append(el('p', `当前分数：${formatScore(v.latestScore || v.score)}`, 'status-card-score'));
        }
      }

      if (v.monitor && v.state !== 'revoked') {
        const m = v.monitor;
        const mBox = el('div', null, 'monitor-box');
        const mHead = el('div', null, 'monitor-head');
        const stEntry = MONITOR_STATE_LABELS.get(m.state);
        mHead.append(
          el('span', '链上监测'),
          el('span', stEntry ? stEntry[0] : String(m.state || '—'), stEntry ? `badge ${stEntry[1]}` : 'badge')
        );
        if (m.protocol) mHead.append(el('span', m.protocol, 'badge'));
        mBox.append(mHead);

        const mMeta = el('div', null, 'monitor-meta');
        if (m.checkedAt) mMeta.append(el('span', `最近检查：${formatUtc(m.checkedAt)}`));
        if (m.height !== null && m.height !== undefined) {
          mMeta.append(el('span', `区块：${Number(m.height).toLocaleString('en-US')}`));
        }
        if (m.lastChangeAt) mMeta.append(el('span', `上次变化：${formatUtc(m.lastChangeAt)}`));
        if (mMeta.childNodes.length) mBox.append(mMeta);

        const warnText = MONITOR_WARNINGS.get(m.state);
        if (warnText) mBox.append(el('p', warnText, 'monitor-warn'));
        card.append(mBox);
      }

      if (v.includedEdition !== null && v.includedEdition !== undefined) {
        const repWrap = el('div', null, 'renew-controls');
        const repBtn = el('button', `免费领取更正版 V${v.includedEdition}`, 'btn btn-sm btn-primary');
        repBtn.type = 'button';
        repBtn.disabled = Boolean(host.isBusy() || actionLock);
        repBtn.addEventListener('click', () => void runReplacement(order, v.includedEdition, repBtn));
        repWrap.append(repBtn);
        card.append(repWrap);
      }

      if (v.ownedOrderId) {
        const renewBox = el('div', null, 'renew-box');
        const ownedRow = el('div', null, 'renew-controls');
        ownedRow.append(el('span', '新版已购', 'badge badge-ok'));
        const jumpBtn = el('button', '查看新版订单', 'btn btn-sm');
        jumpBtn.type = 'button';
        jumpBtn.addEventListener('click', () => onSelectOrderForce(v.ownedOrderId));
        ownedRow.append(jumpBtn);
        renewBox.append(ownedRow);
        card.append(renewBox);
      } else if (v.processingOrderId) {
        const renewBox = el('div', null, 'renew-box');
        renewBox.append(el('p', '新版订单正在处理，请勿重复购买。', 'status-card-reason'));
        const procRow = el('div', null, 'renew-controls');
        const jumpBtn = el('button', '查看对应订单', 'btn btn-sm');
        jumpBtn.type = 'button';
        jumpBtn.addEventListener('click', () => onSelectOrderForce(v.processingOrderId));
        procRow.append(jumpBtn);
        renewBox.append(procRow);
        card.append(renewBox);
      } else if (v.canPurchase) {
        const renewBox = el('div', null, 'renew-box');
        const priceText = v.latestAmount ? formatTestUsdc(v.latestAmount) : '以报价为准';
        renewBox.append(el('p', `新增数据完整版（V${v.latestEdition}）需另行购买，报价 ${priceText}，不会自动扣费。`, 'status-card-reason'));
        if (role === 'buyer') {
          const controls = el('div', null, 'renew-controls');
          const railSel = el('select');
          railSel.setAttribute('aria-label', '新版结算方式');
          for (const [val, text] of [['invoice', '月结账单'], ['x402', 'x402 按次结算'], ['direct', '按报价直转']]) {
            const opt = el('option', text);
            opt.value = val;
            railSel.append(opt);
          }
          railSel.addEventListener('change', () => {
            renewKey = null;
            renewRequestId = null;
          });
          const renewBtn = el('button', '获取新版报价', 'btn btn-sm btn-primary');
          renewBtn.type = 'button';
          renewBtn.disabled = Boolean(host.isBusy() || actionLock);
          renewBtn.addEventListener('click', () => void runRenew(order, v.latestEdition, railSel.value, renewBtn));
          controls.append(railSel, renewBtn);
          renewBox.append(controls);
        } else {
          renewBox.append(el('p', '如需完整新版，请联系采购经办发起新版报价。', 'status-card-note'));
        }
        card.append(renewBox);
      }

      card.append(el('p', '状态由服务端实时返回，不改原报告。', 'status-card-note'));
    }

    function renderAlerts() {
      const panel = $('alerts-panel');
      const role = host.getRole();
      if (role !== 'buyer' && role !== 'reader') {
        panel.hidden = true;
        return;
      }
      const items = Array.isArray(alertsData.items) ? alertsData.items : [];
      if (!items.length) {
        panel.hidden = true;
        return;
      }
      panel.hidden = false;
      $('alerts-meta').textContent = alertsData.more
        ? `未读 ${items.length} 条（仅显示近期动态）`
        : `未读 ${items.length} 条`;

      const list = $('alerts-list');
      list.replaceChildren();
      const ordered = [...items].reverse();
      for (const item of ordered) {
        const row = el('div', null, 'alert-item');
        const main = el('div', null, 'alert-main');
        const top = el('div', null, 'alert-top');
        const kindEntry = ALERT_KIND_LABELS.get(item.kind);
        top.append(
          el('span', kindEntry ? kindEntry[0] : item.kind, kindEntry ? `badge ${kindEntry[1]}` : 'badge'),
          el('strong', `${item.title || '报告'} · ${item.caseId || ''}`),
          el('span', `V${item.edition}`, 'badge')
        );
        const obs = item.observation;
        let obsLine = '';
        if (obs && typeof obs === 'object') {
          const obsParts = [];
          if (obs.protocol) obsParts.push(obs.protocol);
          if (obs.fromHeight !== null && obs.fromHeight !== undefined &&
              obs.throughHeight !== null && obs.throughHeight !== undefined) {
            obsParts.push(`区块 ${Number(obs.fromHeight).toLocaleString('en-US')}–${Number(obs.throughHeight).toLocaleString('en-US')}`);
          }
          if (typeof obs.added === 'number' && obs.added > 0) {
            obsParts.push(`新增 ${obs.added} 条`);
          }
          if (obs.summary) obsParts.push(obs.summary);
          obsLine = obsParts.join(' · ');
        }

        const subParts = [];
        if (item.reason && (!obs?.summary || !obs.summary.includes(item.reason))) {
          subParts.push(item.reason);
        }
        if (item.kind !== 'revoked' && item.scoreChanged && (item.previousScore || item.score)) {
          subParts.push(`分数：${formatScore(item.previousScore)} → ${formatScore(item.score)}`);
        }
        subParts.push(formatUtc(item.createdAt));

        main.append(top);
        if (obsLine) main.append(el('div', obsLine, 'alert-obs'));
        main.append(el('div', subParts.filter(Boolean).join(' · '), 'alert-sub'));

        const actions = el('div', null, 'alert-actions');
        if (item.orderId) {
          const goBtn = el('button', '查看订单', 'btn btn-sm');
          goBtn.type = 'button';
          goBtn.addEventListener('click', () => onSelectOrder(item.orderId));
          actions.append(goBtn);
        }
        const ackBtn = el('button', '已读', 'btn btn-sm');
        ackBtn.type = 'button';
        ackBtn.addEventListener('click', () => void ackAlert(item.id, ackBtn));
        actions.append(ackBtn);

        row.append(main, actions);
        list.append(row);
      }
    }

    async function fetchAlerts() {
      const role = host.getRole();
      if (role !== 'buyer' && role !== 'reader') {
        alertsData = { items: [], more: false };
        renderAlerts();
        return;
      }
      const seq = ++alertsSeq;
      try {
        const data = await apiJson('/api/commerce/alerts');
        if (seq !== alertsSeq) return;
        alertsData = { items: Array.isArray(data?.items) ? data.items : [], more: Boolean(data?.more) };
        renderAlerts();
      } catch (err) {
        if (seq !== alertsSeq) return;
        if (err.status === 401 || err.status === 403) {
          onAuthLoss(err.message);
        }
      }
    }

    async function ackAlert(alertId, btn) {
      btn.disabled = true;
      try {
        await apiJson(`/api/commerce/alerts/${encodeURIComponent(alertId)}/ack`, { method: 'POST', body: {} });
        await fetchAlerts();
      } catch (err) {
        btn.disabled = false;
        if (err.status === 401 || err.status === 403) onAuthLoss(err.message);
        else setBanner(err.message || '标记已读失败。', 'err');
      }
    }

    function startFallbackPoll() {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        const role = host.getRole();
        if (role !== 'buyer' && role !== 'reader') {
          stopWatch();
          return;
        }
        void fetchAlerts();
        const cur = host.getSelectedOrder();
        if (isEligibleOrder(cur, role)) void fetchReportStatus(cur, true);
      }, 15000);
    }

    function ensureWatch(sessionKey) {
      const role = host.getRole();
      if (role !== 'buyer' && role !== 'reader') {
        stopWatch();
        activeSessionKey = null;
        return;
      }
      if (activeSessionKey === sessionKey && watchSource) return;
      stopWatch();
      activeSessionKey = sessionKey;
      void fetchAlerts();

      if (typeof EventSource !== 'function') {
        startFallbackPoll();
        return;
      }

      const es = new EventSource('/api/commerce/watch');
      watchSource = es;
      es.addEventListener('open', () => {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      });
      es.addEventListener('change', () => {
        if (watchSource !== es) return;
        void fetchAlerts();
        void onBackgroundSync();
        const cur = host.getSelectedOrder();
        if (isEligibleOrder(cur, host.getRole())) void fetchReportStatus(cur, true);
      });
      es.addEventListener('error', () => {
        if (watchSource !== es) return;
        startFallbackPoll();
      });
    }

    function onOrderSelected(order) {
      const role = host.getRole();
      if (!isEligibleOrder(order, role)) {
        clearOrderStatus();
        return;
      }
      if (statusOrderId !== order.id) {
        void fetchReportStatus(order, false);
      }
    }

    window.addEventListener('online', () => {
      const role = host.getRole();
      if (role !== 'buyer' && role !== 'reader') return;
      void fetchAlerts();
      const cur = host.getSelectedOrder();
      if (isEligibleOrder(cur, role)) void fetchReportStatus(cur, false);
    });

    return {
      resetAll,
      clearOrderStatus,
      ensureWatch,
      onOrderSelected,
      renderStatusCard,
      canPickupOriginal,
      isSuperseded,
      isEligibleOrder,
      isMatchingReplacement: (pickup, orderId) => isMatchingReplacement(pickup, orderId, getStatusFor(orderId)?.value),
      fetchAlerts,
      stopWatch,
    };
  };
})();
