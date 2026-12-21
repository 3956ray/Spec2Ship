'use strict';

(function () {
  const REQUEST_TIMEOUT_MS = 20000;
  const CHECK_MAX_AGE_MS = 60000;
  const CHECK_MAX_FUTURE_MS = 15000;
  const MONITOR_STALE_MS = 5 * 60 * 1000;
  const RETRY_DELAY_MS = 6000;
  const MAX_AUTO_RETRIES = 3;

  const VALID_STATUSES = new Set(['Pending', 'Active', 'Expired', 'Revoked', 'Refunded', 'Unrated']);
  const VALID_GRADES = new Set(['A', 'B', 'C', 'D', 'F']);
  const HEX64_RE = /^0x[0-9a-fA-F]{64}$/;
  const HEX_RE = /^0x[0-9a-fA-F]+$/;

  const els = {
    pillChain: document.getElementById('pill-chain'),
    btnRefresh: document.getElementById('btn-refresh'),
    publicError: document.getElementById('public-error'),
    publicPlaceholder: document.getElementById('public-placeholder'),
    publicBody: document.getElementById('public-body'),
    statusStrip: document.getElementById('status-strip'),
    kvRequest: document.getElementById('kv-request'),
    kvMonitor: document.getElementById('kv-monitor'),
    addrList: document.getElementById('addr-list'),
    btnPrivate: document.getElementById('btn-private'),
    privateIntro: document.getElementById('private-intro'),
    privateAlert: document.getElementById('private-alert'),
    privateBody: document.getElementById('private-body'),
    privateScoreBox: document.getElementById('private-score-box'),
    privateKv: document.getElementById('private-kv')
  };

  let publicSeq = 0;
  let privateSeq = 0;
  let publicController = null;
  let privateController = null;
  let expiryTimer = null;
  let retryTimer = null;
  let retryAttempt = 0;
  let lastPublic = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function isNonNegInt(v) {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0;
  }

  function isHex(v) {
    return typeof v === 'string' && HEX_RE.test(v);
  }

  function isHex64(v) {
    return typeof v === 'string' && HEX64_RE.test(v);
  }

  function isValidIso(v) {
    return typeof v === 'string' && v.length > 0 && !Number.isNaN(Date.parse(v));
  }

  function isValidScore(v) {
    return v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
  }

  function isValidGrade(v) {
    return v === null || (typeof v === 'string' && VALID_GRADES.has(v));
  }

  function shortHex(hex) {
    if (typeof hex !== 'string') return '—';
    if (hex.length <= 18) return hex;
    return hex.slice(0, 10) + '…' + hex.slice(-8);
  }

  function formatUtc(iso) {
    if (!isValidIso(iso)) return '—';
    return new Date(iso).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
  }

  function formatFee(fee, status) {
    if (typeof fee !== 'string' || !fee.trim()) return '—';
    const trimmed = fee.trim();
    const base = /\bRPTEST$/i.test(trimmed) ? trimmed : trimmed + ' RPTEST';
    if (status === 'Pending') return base + ' (initial fee escrowed)';
    if (status === 'Refunded') return 'Initial fee refunded · net ' + base;
    return base;
  }

  function validatePublicPayload(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return 'Invalid assessment response format.';
    }
    if (data.chainId !== 400) {
      return 'Unexpected chain ID (expected ME EVM testnet 400).';
    }
    if (!isHex(data.registry) || !isHex(data.oracle) || !isHex(data.lender)) {
      return 'Missing or invalid contract addresses.';
    }
    if (!isValidIso(data.checkedAt)) {
      return 'Invalid check timestamp.';
    }
    if (typeof data.institutionActive !== 'boolean') {
      return 'Invalid institution authorization state.';
    }
    if (data.request !== null) {
      const r = data.request;
      if (!r || typeof r !== 'object' || Array.isArray(r)) {
        return 'Invalid request object.';
      }
      if (!isNonNegInt(r.id) || !isNonNegInt(r.version) || !isNonNegInt(r.height) || !isNonNegInt(r.checks)) {
        return 'Invalid numeric request fields.';
      }
      if (!VALID_STATUSES.has(r.status)) {
        return 'Invalid request status.';
      }
      if (typeof r.fee !== 'string' || !r.fee.trim()) {
        return 'Invalid request fee.';
      }
      if (r.meets !== null && typeof r.meets !== 'boolean') {
        return 'Invalid threshold decision flag.';
      }
      if (!isHex64(r.digest)) {
        return 'Invalid report digest.';
      }
      if (r.validUntil !== null && !isValidIso(r.validUntil)) {
        return 'Invalid validity timestamp.';
      }
      if (r.monitorUntil !== null && !isValidIso(r.monitorUntil)) {
        return 'Invalid monitoring timestamp.';
      }
      if (typeof r.monitoring !== 'boolean') {
        return 'Invalid monitoring state.';
      }
      if (r.checkedAt !== null && !isValidIso(r.checkedAt)) {
        return 'Invalid monitoring check timestamp.';
      }
      if (r.requestTx !== null && !isHex(r.requestTx)) {
        return 'Invalid request transaction hash.';
      }
      if (r.callbackTx !== null && !isHex(r.callbackTx)) {
        return 'Invalid callback transaction hash.';
      }
    }
    return null;
  }

  function validatePrivatePayload(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return 'Invalid private report response.';
    }
    if (!isNonNegInt(data.id) || !isNonNegInt(data.version)) {
      return 'Invalid private report identifiers.';
    }
    if (!isHex64(data.digest)) {
      return 'Invalid private report digest.';
    }
    if (!isValidScore(data.score) || !isValidGrade(data.grade)) {
      return 'Invalid private score or grade.';
    }
    if (typeof data.subject !== 'string' || !data.subject.trim()) {
      return 'Missing evaluated subject address.';
    }
    if (!isValidIso(data.validUntil)) {
      return 'Invalid private report validity timestamp.';
    }
    return null;
  }

  function evaluatePublic(data, nowMs) {
    if (!data) {
      return { active: false, fresh: false, statusLabel: 'Unavailable', cutoffMs: null };
    }
    const checkedAtMs = Date.parse(data.checkedAt);
    const ageMs = nowMs - checkedAtMs;
    const fresh = Number.isFinite(checkedAtMs) && ageMs <= CHECK_MAX_AGE_MS && ageMs >= -CHECK_MAX_FUTURE_MS;
    if (!fresh) {
      return { active: false, fresh: false, statusLabel: 'Stale', cutoffMs: null };
    }
    if (data.request && data.request.status === 'Refunded') return { active: false, fresh: true, statusLabel: 'Refunded', cutoffMs: null };
    if (!data.institutionActive) {
      return { active: false, fresh: true, statusLabel: 'Suspended', cutoffMs: null };
    }
    const req = data.request;
    if (!req) {
      return { active: false, fresh: true, statusLabel: 'No request', cutoffMs: null };
    }
    if (req.status !== 'Active') {
      return { active: false, fresh: true, statusLabel: req.status, cutoffMs: null };
    }
    if (!isValidIso(req.validUntil)) {
      return { active: false, fresh: true, statusLabel: 'Expired', cutoffMs: null };
    }
    const validUntilMs = Date.parse(req.validUntil);
    if (nowMs >= validUntilMs) {
      return { active: false, fresh: true, statusLabel: 'Expired', cutoffMs: null };
    }
    const cutoffMs = Math.min(validUntilMs, checkedAtMs + CHECK_MAX_AGE_MS);
    return { active: true, fresh: true, statusLabel: 'Active', cutoffMs: cutoffMs };
  }

  function describeMonitoring(ev, req, nowMs) {
    if (!req) return '—';
    if (!ev.fresh) return 'Refresh required';
    if (!req.monitoring) return 'Inactive';
    if (req.monitorUntil && nowMs >= Date.parse(req.monitorUntil)) {
      return 'Subscription ended';
    }
    if (!req.checkedAt || !isValidIso(req.checkedAt)) {
      return 'Delayed (no recent check)';
    }
    const lastCheckMs = Date.parse(req.checkedAt);
    const delayMs = nowMs - lastCheckMs;
    if (delayMs > MONITOR_STALE_MS || delayMs < -CHECK_MAX_FUTURE_MS) {
      return 'Delayed (last check >5m ago)';
    }
    return 'Subscribed (recent check)';
  }

  function clearExpiryTimer() {
    if (expiryTimer !== null) {
      window.clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  }

  function clearRetryTimer() {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function scheduleExpiry(cutoffMs) {
    clearExpiryTimer();
    if (typeof cutoffMs !== 'number' || !Number.isFinite(cutoffMs)) return;
    const delayMs = Math.max(0, cutoffMs - Date.now()) + 50;
    expiryTimer = window.setTimeout(function () {
      expiryTimer = null;
      enforceFreshness();
    }, delayMs);
  }

  function clearPrivateReport(alertMessage, isAuthPrompt) {
    if (privateController) {
      privateController.abort();
      privateController = null;
    }
    privateSeq += 1;
    els.privateBody.hidden = true;
    els.privateScoreBox.replaceChildren();
    els.privateKv.replaceChildren();
    els.privateAlert.replaceChildren();

    if (alertMessage) {
      els.privateAlert.className = isAuthPrompt ? 'alert-box alert-info' : 'alert-box';
      els.privateAlert.append(el('div', null, alertMessage));
      if (isAuthPrompt) {
        const actions = el('div', 'alert-actions');
        const link = el('a', 'btn btn-xs btn-primary', 'Sign in at Institutional Workbench');
        link.href = '/institution.html';
        actions.append(link);
        els.privateAlert.append(actions);
      }
      els.privateAlert.hidden = false;
    } else {
      els.privateAlert.hidden = true;
    }
  }

  function clearPublicPanel(placeholderText) {
    clearExpiryTimer();
    els.publicBody.hidden = true;
    els.statusStrip.replaceChildren();
    els.kvRequest.replaceChildren();
    els.kvMonitor.replaceChildren();
    els.btnPrivate.disabled = true;
    if (placeholderText) {
      els.publicPlaceholder.textContent = placeholderText;
      els.publicPlaceholder.hidden = false;
    } else {
      els.publicPlaceholder.hidden = true;
    }
  }

  function showPublicError(message) {
    lastPublic = null;
    clearPublicPanel(null);
    clearPrivateReport(null, false);
    els.publicError.textContent = message;
    els.publicError.hidden = false;
    els.addrList.replaceChildren(
      el('p', 'panel-note', 'Contract addresses unavailable until an on-chain check succeeds.')
    );
  }

  function makeCopyButton(value) {
    const btn = el('button', 'btn btn-xs', 'Copy');
    btn.type = 'button';
    btn.addEventListener('click', function () {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        btn.textContent = 'Unsupported';
        return;
      }
      navigator.clipboard.writeText(value).then(function () {
        btn.textContent = 'Copied';
        window.setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
      }, function () {
        btn.textContent = 'Copy failed';
        window.setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
      });
    });
    return btn;
  }

  function appendKv(dl, label, value, isMono) {
    dl.append(el('dt', null, label));
    dl.append(el('dd', isMono ? 'mono' : null, value));
  }

  function appendCopyableHashKv(dl, label, hash) {
    dl.append(el('dt', null, label));
    const dd = el('dd', null);
    if (!hash) {
      dd.textContent = '—';
    } else {
      const wrap = el('div', 'tx-row');
      wrap.append(el('span', 'tx-hash', hash));
      wrap.append(makeCopyButton(hash));
      dd.append(wrap);
    }
    dl.append(dd);
  }

  function makeStatCard(label, value, tone) {
    const card = el('div', 'stat-card');
    if (tone) card.setAttribute('data-tone', tone);
    card.append(el('span', 'stat-label', label));
    card.append(el('span', 'stat-val', value));
    return card;
  }

  function renderAddresses(data) {
    const rows = [
      { label: 'Registry Contract', value: data.registry },
      { label: 'Assessment Oracle', value: data.oracle },
      { label: 'Lending Contract', value: data.lender }
    ];
    els.addrList.replaceChildren();
    rows.forEach(function (entry) {
      const row = el('div', 'addr-row');
      const meta = el('div', 'addr-meta');
      meta.append(el('span', 'addr-label', entry.label));
      meta.append(el('span', 'mono', entry.value));
      row.append(meta);
      row.append(makeCopyButton(entry.value));
      els.addrList.append(row);
    });
  }

  function renderPublic(data) {
    clearExpiryTimer();
    els.publicError.hidden = true;
    els.publicPlaceholder.hidden = true;
    els.statusStrip.replaceChildren();
    els.kvRequest.replaceChildren();
    els.kvMonitor.replaceChildren();

    els.pillChain.textContent = 'ME EVM testnet · ' + String(data.chainId);

    const nowMs = Date.now();
    const ev = evaluatePublic(data, nowMs);
    const req = data.request;

    const authLabel = !ev.fresh
      ? 'Stale check'
      : (data.institutionActive ? 'Authorized' : 'Suspended');
    const authTone = !ev.fresh ? 'warn' : (data.institutionActive ? 'ok' : 'bad');

    let decisionLabel = 'Unavailable';
    let decisionTone = 'bad';
    if (ev.active && req) {
      if (req.meets === true) {
        decisionLabel = 'Meets threshold (90)';
        decisionTone = 'ok';
      } else if (req.meets === false) {
        decisionLabel = 'Below threshold (90)';
        decisionTone = 'warn';
      }
    } else if (ev.statusLabel === 'Pending') {
      decisionLabel = 'Escrowed · pending callback';
      decisionTone = 'warn';
    } else if (ev.statusLabel === 'Refunded') {
      decisionLabel = 'Refunded';
      decisionTone = 'warn';
    }

    const statusTone = ev.active
      ? 'ok'
      : (ev.statusLabel === 'Pending' || ev.statusLabel === 'Stale' || ev.statusLabel === 'Refunded' ? 'warn' : 'bad');

    els.statusStrip.append(makeStatCard('Institution', authLabel, authTone));
    els.statusStrip.append(makeStatCard('Assessment Status', ev.statusLabel, statusTone));
    els.statusStrip.append(makeStatCard('Threshold Decision', decisionLabel, decisionTone));

    appendKv(els.kvRequest, 'Request ID', req ? '#' + String(req.id) : '—', false);
    appendKv(els.kvRequest, 'Payment', req ? formatFee(req.fee, ev.statusLabel) : '—', false);
    appendKv(els.kvRequest, 'Version', req ? 'v' + String(req.version) : '—', false);
    appendKv(els.kvRequest, 'Digest', req ? shortHex(req.digest) : '—', true);
    appendKv(els.kvRequest, 'Valid Until', req && req.validUntil ? formatUtc(req.validUntil) : '—', false);
    appendCopyableHashKv(els.kvRequest, 'Request Tx', req ? req.requestTx : null);
    appendCopyableHashKv(els.kvRequest, 'Callback Tx', req ? req.callbackTx : null);

    appendKv(els.kvMonitor, 'Monitoring', describeMonitoring(ev, req, nowMs), false);
    appendKv(els.kvMonitor, 'Monitor Until', req && req.monitorUntil ? formatUtc(req.monitorUntil) : '—', false);
    appendKv(els.kvMonitor, 'Observed Height', req ? String(req.height) : '—', false);
    appendKv(els.kvMonitor, 'Last Monitor Check', req && req.checkedAt ? formatUtc(req.checkedAt) : '—', false);
    appendKv(els.kvMonitor, 'Checks Run', req ? String(req.checks) : '—', false);
    appendKv(els.kvMonitor, 'API Checked At', formatUtc(data.checkedAt), false);

    els.publicBody.hidden = false;
    renderAddresses(data);

    if (ev.fresh) scheduleExpiry(ev.cutoffMs || Date.parse(data.checkedAt) + CHECK_MAX_AGE_MS);
    if (ev.active) {
      els.btnPrivate.disabled = false;
      els.privateIntro.textContent = 'Signed-in institutional sessions can view the matching score, grade, and evaluated wallet for active request #' + String(req.id) + '.';

    } else {
      els.btnPrivate.disabled = true;
      els.privateIntro.textContent = 'Private report details are available only while the institution is authorized and an assessment is active.';
      clearPrivateReport(null, false);
    }
  }

  function enforceFreshness() {
    if (!lastPublic) return;
    const ev = evaluatePublic(lastPublic, Date.now());
    if (!ev.active) {
      clearPrivateReport(null, false);
      if (!els.publicBody.hidden) {
        renderPublic(lastPublic);
      }
    }
  }

  function renderPrivateReport(priv) {
    els.privateAlert.hidden = true;
    els.privateScoreBox.replaceChildren();
    els.privateKv.replaceChildren();

    const hasScore = typeof priv.score === 'number' && typeof priv.grade === 'string';
    if (hasScore) {
      const row = el('div', 'private-score-row');
      const g = el('span', 'grade-letter', priv.grade);
      g.setAttribute('data-grade', priv.grade);
      g.setAttribute('aria-label', 'Grade ' + priv.grade);
      row.append(g);

      const pct = el('span', 'score-pct', String(priv.score) + '%');
      pct.setAttribute('aria-label', 'Score ' + String(priv.score) + ' percent');
      row.append(pct);
      els.privateScoreBox.append(row);

      const badges = el('div', 'private-badges');
      badges.append(el('span', 'badge badge-ok', 'Matched to active public record'));
      els.privateScoreBox.append(badges);
    } else {
      const row = el('div', 'private-score-row');
      row.append(el('span', 'score-unavailable', 'Score unavailable'));
      els.privateScoreBox.append(row);
    }

    appendKv(els.privateKv, 'Evaluated Wallet', priv.subject, true);
    appendKv(els.privateKv, 'Request ID', '#' + String(priv.id), false);
    appendKv(els.privateKv, 'Version', 'v' + String(priv.version), false);
    appendKv(els.privateKv, 'Digest', shortHex(priv.digest), true);
    appendKv(els.privateKv, 'Valid Until', formatUtc(priv.validUntil), false);

    els.privateBody.hidden = false;
  }

  function schedulePublicRetry(seq, baseMessage) {
    clearRetryTimer();
    if (document.visibilityState === 'hidden' || retryAttempt >= MAX_AUTO_RETRIES) {
      showPublicError(baseMessage);
      return;
    }
    const nextAttempt = retryAttempt + 1;
    showPublicError(
      baseMessage + ' Retrying in 6 seconds (attempt ' + String(nextAttempt) + ' of ' + String(MAX_AUTO_RETRIES) + ')…'
    );
    retryTimer = window.setTimeout(function () {
      retryTimer = null;
      if (seq !== publicSeq || document.visibilityState === 'hidden') return;
      retryAttempt = nextAttempt;
      loadPublic(true);
    }, RETRY_DELAY_MS);
  }

  async function loadPublic(isAutoRetry) {
    clearRetryTimer();
    if (!isAutoRetry) {
      retryAttempt = 0;
    }
    if (publicController) {
      publicController.abort();
      publicController = null;
    }
    const seq = ++publicSeq;
    els.btnRefresh.disabled = !isAutoRetry;
    els.btnRefresh.textContent = isAutoRetry ? 'Refresh' : 'Checking…';
    els.publicError.hidden = true;
    clearPrivateReport(null, false);
    clearPublicPanel('Checking on-chain assessment state…');

    const controller = new AbortController();
    publicController = controller;
    const timer = window.setTimeout(function () {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch('/api/assessments', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal
      });
      if (seq !== publicSeq) return;
      if (res.status === 503) {
        schedulePublicRetry(seq, 'Assessment state is temporarily unavailable (HTTP 503). Displayed state cleared.');
        return;
      }
      if (!res.ok) {
        throw new Error('Assessment status check failed (HTTP ' + String(res.status) + ').');
      }
      const data = await res.json();
      if (seq !== publicSeq) return;

      const err = validatePublicPayload(data);
      if (err) {
        throw new Error(err);
      }

      retryAttempt = 0;
      lastPublic = data;
      renderPublic(data);
    } catch (err) {
      if (seq !== publicSeq) return;
      if (err && err.name === 'AbortError') {
        schedulePublicRetry(seq, 'Assessment check timed out. Displayed state cleared.');
      } else {
        const msg = err && err.message ? err.message : 'Unable to reach /api/assessments.';
        showPublicError(msg);
      }
    } finally {
      window.clearTimeout(timer);
      if (publicController === controller) {
        publicController = null;
      }
      if (seq === publicSeq) {
        els.btnRefresh.disabled = false;
        els.btnRefresh.textContent = 'Refresh';
      }
    }
  }

  async function loadPrivateReport() {
    const pubEv = evaluatePublic(lastPublic, Date.now());
    if (!pubEv.active || !lastPublic || !lastPublic.request) {
      clearPrivateReport('Private report can only be viewed when the public assessment is active and valid.', false);
      enforceFreshness();
      return;
    }

    if (privateController) {
      privateController.abort();
      privateController = null;
    }
    const seq = ++privateSeq;
    const expectedReq = lastPublic.request;

    els.btnPrivate.disabled = true;
    els.btnPrivate.textContent = 'Loading…';
    els.privateAlert.hidden = true;
    els.privateBody.hidden = true;
    els.privateScoreBox.replaceChildren();
    els.privateKv.replaceChildren();

    const controller = new AbortController();
    privateController = controller;
    const timer = window.setTimeout(function () {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch('/api/commerce/assessments', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal
      });
      if (seq !== privateSeq) return;

      if (res.status === 401 || res.status === 403) {
        clearPrivateReport('Sign in to an authorized institutional session to view private report details.', true);
        return;
      }
      if (res.status === 409) {
        clearPrivateReport('Assessment state has changed or is awaiting confirmation. Click Refresh to load the latest state.', false);
        return;
      }
      if (!res.ok) {
        throw new Error('Private report request failed (HTTP ' + String(res.status) + ').');
      }
      const priv = await res.json();
      if (seq !== privateSeq) return;

      const vErr = validatePrivatePayload(priv);
      if (vErr) {
        throw new Error(vErr);
      }

      const nowMs = Date.now();
      const freshPubEv = evaluatePublic(lastPublic, nowMs);
      if (!freshPubEv.active || !lastPublic || !lastPublic.request) {
        enforceFreshness();
        clearPrivateReport('Public assessment is no longer active. Click Refresh to check the latest state.', false);
        return;
      }

      const curReq = lastPublic.request;
      const matchesPublic = (
        priv.id === expectedReq.id &&
        priv.id === curReq.id &&
        priv.version === curReq.version &&
        priv.digest.toLowerCase() === curReq.digest.toLowerCase() &&
        Date.parse(priv.validUntil) === Date.parse(curReq.validUntil) &&
        nowMs < Date.parse(priv.validUntil)
      );

      if (!matchesPublic) {
        clearPrivateReport('Private report digest or version does not match the displayed public state. Click Refresh to reload.', false);
        return;
      }

      renderPrivateReport(priv);
    } catch (err) {
      if (seq !== privateSeq) return;
      const msg = err && err.name === 'AbortError'
        ? 'Private report request timed out.'
        : (err && err.message ? err.message : 'Unable to load private report.');
      clearPrivateReport(msg, false);
    } finally {
      window.clearTimeout(timer);
      if (privateController === controller) {
        privateController = null;
      }
      const stillActive = evaluatePublic(lastPublic, Date.now()).active;
      els.btnPrivate.textContent = 'View private report';
      els.btnPrivate.disabled = !stillActive;
    }
  }

  els.btnRefresh.addEventListener('click', function () {
    loadPublic(false);
  });
  els.btnPrivate.addEventListener('click', loadPrivateReport);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      clearRetryTimer();
      clearPrivateReport(null, false);
    } else if (document.visibilityState === 'visible') {
      enforceFreshness();
    }
  });

  window.addEventListener('pagehide', function () {
    clearRetryTimer();
    clearPrivateReport(null, false);
  });

  loadPublic(false);
})();
