'use strict';

(function () {
  const EXPLORER_ORIGIN = 'https://www.explorer-testnet.me';
  const EXPLORER_PATH_PREFIX = '/en-US/transactions/';
  const REQUEST_TIMEOUT_MS = 22000;
  const AUTO_REFRESH_MS = 45000;
  const CHECK_MAX_AGE_MS = 60000;
  const CHECK_MAX_FUTURE_MS = 15000;

  const VALID_STATUSES = new Set(['Active', 'Stale', 'Expired', 'Revoked', 'Missing']);
  const VALID_DECISIONS = new Set(['Meets threshold', 'Below threshold', 'Unavailable']);
  const VALID_MODES = new Set(['backfill', 'monitor', 'renewal']);
  const VALID_GRADES = new Set(['A', 'B', 'C', 'D', 'F']);
  const MODE_LABELS = {
    backfill: 'Backfill',
    monitor: 'Monitor',
    renewal: 'Renewal'
  };

  const els = {
    pillChain: document.getElementById('pill-chain'),
    pillScope: document.getElementById('pill-scope'),
    pillThreshold: document.getElementById('pill-threshold'),
    btnRefresh: document.getElementById('btn-refresh'),
    liveError: document.getElementById('live-error'),
    liveBody: document.getElementById('live-body'),
    liveScoreBox: document.getElementById('live-score-box'),
    liveKv: document.getElementById('live-kv'),
    livePlaceholder: document.getElementById('live-placeholder'),
    historyMeta: document.getElementById('history-meta'),
    historyList: document.getElementById('history-list'),
    addrList: document.getElementById('addr-list')
  };

  let fetchSeq = 0;
  let activeController = null;
  let expiryTimer = null;
  let lastData = null;
  let hasHistory = false;
  let hasRefs = false;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function isNonNegInt(v) {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0;
  }

  function isHexString(v) {
    return typeof v === 'string' && /^0x[0-9a-fA-F]+$/.test(v);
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

  function safeExplorerUrl(url) {
    if (typeof url !== 'string' || !url.startsWith(EXPLORER_ORIGIN + EXPLORER_PATH_PREFIX)) {
      return null;
    }
    try {
      const parsed = new URL(url);
      if (parsed.origin === EXPLORER_ORIGIN && parsed.pathname.startsWith(EXPLORER_PATH_PREFIX)) {
        return parsed.href;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function shortHex(hex) {
    if (typeof hex !== 'string') return '—';
    if (hex.length <= 18) return hex;
    return hex.slice(0, 10) + '…' + hex.slice(-8);
  }

  function formatUtc(iso) {
    if (!isValidIso(iso)) return '—';
    const d = new Date(iso);
    return d.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
  }

  function formatScore(score) {
    if (typeof score !== 'number' || !Number.isFinite(score)) return '—';
    return String(score) + '%';
  }

  function decisionBadgeClass(decision) {
    if (decision === 'Meets threshold') return 'badge badge-ok';
    if (decision === 'Below threshold') return 'badge badge-warn';
    return 'badge badge-bad';
  }

  function statusBadgeClass(status, usable) {
    if (status === 'Active' && usable) return 'badge badge-ok';
    if (status === 'Stale' || status === 'Expired') return 'badge badge-warn';
    return 'badge badge-bad';
  }

  function validatePayload(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return 'Invalid feed response format.';
    }
    if (data.chainId !== 400) {
      return 'Unexpected chain ID (expected ME EVM testnet 400).';
    }
    if (!isHexString(data.registry) || !isHexString(data.lender) || !isHexString(data.series)) {
      return 'Missing or invalid on-chain contract or series identifiers.';
    }
    if (typeof data.scope !== 'string' || !data.scope.trim()) {
      return 'Missing feed scope.';
    }
    if (!isNonNegInt(data.height)) {
      return 'Invalid chain height.';
    }
    if (!isValidIso(data.checkedAt)) {
      return 'Invalid check timestamp.';
    }
    if (typeof data.threshold !== 'number' || !Number.isFinite(data.threshold) || data.threshold < 0 || data.threshold > 100) {
      return 'Invalid lending threshold.';
    }
    if (data.current !== null) {
      const c = data.current;
      if (!c || typeof c !== 'object' || Array.isArray(c)) {
        return 'Invalid current state object.';
      }
      if (!VALID_STATUSES.has(c.status)) {
        return 'Invalid current status.';
      }
      if (typeof c.verified !== 'boolean') {
        return 'Invalid verification flag.';
      }
      if (!VALID_DECISIONS.has(c.decision)) {
        return 'Invalid lending decision.';
      }
      if (!isValidScore(c.score) || !isValidGrade(c.grade)) {
        return 'Invalid current score or grade.';
      }
      if (c.version !== null && c.version !== undefined && !isNonNegInt(c.version)) {
        return 'Invalid current version.';
      }
      if (c.observedBlock !== null && c.observedBlock !== undefined && !isNonNegInt(c.observedBlock)) {
        return 'Invalid observed block.';
      }
      if (c.validUntil !== null && c.validUntil !== undefined && !isValidIso(c.validUntil)) {
        return 'Invalid validity timestamp.';
      }
      if (c.freshUntil !== null && c.freshUntil !== undefined && !isValidIso(c.freshUntil)) {
        return 'Invalid freshness timestamp.';
      }
      if (c.digest !== null && c.digest !== undefined && !isHexString(c.digest)) {
        return 'Invalid report digest.';
      }
    }
    if (!Array.isArray(data.history)) {
      return 'Invalid history list.';
    }
    for (let i = 0; i < data.history.length; i += 1) {
      const item = data.history[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return 'Invalid history entry.';
      }
      if (!isNonNegInt(item.version) || !isNonNegInt(item.block) || !isNonNegInt(item.observedBlock)) {
        return 'Invalid version or block number in history.';
      }
      if (!isValidScore(item.score) || !isValidGrade(item.grade)) {
        return 'Invalid score or grade in history.';
      }
      if (!VALID_DECISIONS.has(item.decision)) {
        return 'Invalid decision in history.';
      }
      if (!VALID_MODES.has(item.mode)) {
        return 'Invalid publish mode in history.';
      }
      if (!isHexString(item.tx) || !isHexString(item.digest)) {
        return 'Invalid transaction hash or digest in history.';
      }
    }
    return null;
  }

  function evaluateCurrent(data, nowMs) {
    const cur = data && data.current;
    if (!cur) {
      return { usable: false, statusLabel: 'Missing', cutoffMs: null };
    }
    const checkedAtMs = Date.parse(data.checkedAt);
    const checkAgeMs = nowMs - checkedAtMs;
    if (!Number.isFinite(checkedAtMs) || checkAgeMs > CHECK_MAX_AGE_MS || checkAgeMs < -CHECK_MAX_FUTURE_MS) {
      return { usable: false, statusLabel: 'Stale', cutoffMs: null };
    }
    if (cur.status !== 'Active') {
      return { usable: false, statusLabel: cur.status, cutoffMs: null };
    }
    if (cur.verified !== true) {
      return { usable: false, statusLabel: 'Unavailable', cutoffMs: null };
    }
    if (typeof cur.score !== 'number' || !Number.isFinite(cur.score) || typeof cur.grade !== 'string' || !VALID_GRADES.has(cur.grade)) {
      return { usable: false, statusLabel: 'Unavailable', cutoffMs: null };
    }
    if (!isValidIso(cur.validUntil) || !isValidIso(cur.freshUntil)) {
      return { usable: false, statusLabel: 'Expired', cutoffMs: null };
    }
    const validUntilMs = Date.parse(cur.validUntil);
    const freshUntilMs = Date.parse(cur.freshUntil);
    if (nowMs >= validUntilMs || nowMs >= freshUntilMs) {
      return { usable: false, statusLabel: 'Expired', cutoffMs: null };
    }
    const cutoffMs = Math.min(validUntilMs, freshUntilMs, checkedAtMs + CHECK_MAX_AGE_MS);
    return { usable: true, statusLabel: 'Active', cutoffMs: cutoffMs };
  }

  function clearExpiryTimer() {
    if (expiryTimer !== null) {
      window.clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  }

  function scheduleExpiryCheck(cutoffMs) {
    clearExpiryTimer();
    if (typeof cutoffMs !== 'number' || !Number.isFinite(cutoffMs)) return;
    const delayMs = Math.max(0, cutoffMs - Date.now()) + 50;
    expiryTimer = window.setTimeout(function () {
      expiryTimer = null;
      enforceCurrentFreshness();
    }, delayMs);
  }

  function enforceCurrentFreshness() {
    if (!lastData) return;
    const ev = evaluateCurrent(lastData, Date.now());
    if (!ev.usable && !els.liveBody.hidden) {
      renderCurrent(lastData);
    }
  }

  function clearLivePanel(placeholderText) {
    clearExpiryTimer();
    els.liveBody.hidden = true;
    els.liveScoreBox.replaceChildren();
    els.liveScoreBox.removeAttribute('data-unavailable');
    els.liveKv.replaceChildren();
    if (placeholderText) {
      els.livePlaceholder.textContent = placeholderText;
      els.livePlaceholder.hidden = false;
    } else {
      els.livePlaceholder.hidden = true;
    }
  }

  function showLiveError(message) {
    lastData = null;
    clearLivePanel(null);
    const suffix = hasHistory
      ? ' Previously loaded version history remains visible below.'
      : '';
    els.liveError.textContent = message + suffix;
    els.liveError.hidden = false;
    if (!hasHistory) {
      els.historyList.replaceChildren(
        el('p', 'panel-note', 'No published version history loaded yet.')
      );
    }
    if (!hasRefs) {
      els.addrList.replaceChildren(
        el('p', 'panel-note', 'On-chain references unavailable until a feed check succeeds.')
      );
    }
  }

  function appendKv(dl, label, value, isMono) {
    dl.append(el('dt', null, label));
    dl.append(el('dd', isMono ? 'mono' : null, value));
  }

  function renderPills(data) {
    els.pillChain.textContent = 'ME EVM testnet · ' + String(data.chainId);
    els.pillScope.textContent = data.scope;
    els.pillThreshold.textContent = 'Lending threshold ' + String(data.threshold);
  }

  function renderCurrent(data) {
    clearExpiryTimer();
    els.liveError.hidden = true;
    els.livePlaceholder.hidden = true;
    els.liveScoreBox.replaceChildren();
    els.liveKv.replaceChildren();

    const cur = data.current;
    const ev = evaluateCurrent(data, Date.now());

    if (ev.usable) {
      els.liveScoreBox.removeAttribute('data-unavailable');
      const row = el('div', 'live-score-row');
      const gradeNode = el('span', 'grade-letter', cur.grade);
      gradeNode.setAttribute('data-grade', cur.grade);
      gradeNode.setAttribute('aria-label', 'Grade ' + cur.grade);
      row.append(gradeNode);

      const scoreNode = el('span', 'score-pct', formatScore(cur.score));
      scoreNode.setAttribute('aria-label', 'Score ' + String(cur.score) + ' percent');
      row.append(scoreNode);
      els.liveScoreBox.append(row);

      const badges = el('div', 'live-badges');
      badges.append(el('span', 'badge badge-ok', 'Active'));
      badges.append(el('span', 'badge badge-ok', 'Verified'));
      badges.append(el('span', decisionBadgeClass(cur.decision), cur.decision));
      els.liveScoreBox.append(badges);

      scheduleExpiryCheck(ev.cutoffMs);
    } else {
      els.liveScoreBox.setAttribute('data-unavailable', 'true');
      const row = el('div', 'live-score-row');
      row.append(el('span', 'score-unavailable', 'Score unavailable'));
      els.liveScoreBox.append(row);

      const badges = el('div', 'live-badges');
      badges.append(el('span', statusBadgeClass(ev.statusLabel, false), ev.statusLabel));
      badges.append(el('span', 'badge badge-bad', 'Not usable'));
      badges.append(el('span', 'badge badge-bad', 'Unavailable'));
      els.liveScoreBox.append(badges);
    }

    appendKv(els.liveKv, 'Status', ev.statusLabel, false);
    appendKv(els.liveKv, 'Version', cur && isNonNegInt(cur.version) ? 'v' + String(cur.version) : '—', false);
    appendKv(els.liveKv, 'Observed Block', cur && isNonNegInt(cur.observedBlock) ? String(cur.observedBlock) : '—', false);
    appendKv(els.liveKv, 'Usable Until', cur && isValidIso(cur.freshUntil) ? formatUtc(cur.freshUntil) : '—', false);
    appendKv(els.liveKv, 'Valid Until', cur && isValidIso(cur.validUntil) ? formatUtc(cur.validUntil) : '—', false);
    appendKv(els.liveKv, 'Digest', cur && cur.digest ? shortHex(cur.digest) : '—', true);
    appendKv(els.liveKv, 'Checked At', formatUtc(data.checkedAt), false);
    appendKv(els.liveKv, 'Chain Height', String(data.height), false);

    els.liveBody.hidden = false;
  }

  function renderHistory(history) {
    const sorted = history.slice().sort(function (a, b) {
      return a.version - b.version;
    });

    els.historyList.replaceChildren();
    if (sorted.length === 0) {
      els.historyMeta.textContent = '0 versions published';
      els.historyList.append(el('p', 'panel-note', 'No published versions found for this series.'));
      hasHistory = true;
      return;
    }

    els.historyMeta.textContent = String(sorted.length) + (sorted.length === 1 ? ' version · ascending' : ' versions · ascending');

    sorted.forEach(function (item) {
      const card = el('div', 'history-card');

      const top = el('div', 'history-top');
      const title = el('div', 'history-title');
      title.append(el('span', null, 'v' + String(item.version)));
      title.append(el('span', 'badge', MODE_LABELS[item.mode] || item.mode));
      title.append(el('span', decisionBadgeClass(item.decision), item.decision));
      top.append(title);

      const scoreWrap = el('div', 'history-score');
      if (typeof item.score === 'number') {
        if (item.grade) {
          const g = el('span', 'grade-letter', item.grade);
          g.setAttribute('data-grade', item.grade);
          g.setAttribute('aria-label', 'Grade ' + item.grade);
          scoreWrap.append(g);
        }
        const pct = el('span', 'history-pct', formatScore(item.score));
        pct.setAttribute('aria-label', 'Score ' + String(item.score) + ' percent');
        scoreWrap.append(pct);
      } else {
        scoreWrap.append(el('span', 'panel-note', 'Score unavailable'));
      }
      top.append(scoreWrap);
      card.append(top);

      const meta = el('div', 'history-meta');
      meta.append(el('span', null, 'ME Hub observed block: ' + String(item.observedBlock)));
      meta.append(el('span', null, 'ME EVM block: ' + String(item.block)));
      card.append(meta);

      const links = el('div', 'history-links');
      const digestSpan = el('span', 'mono', 'Digest ' + shortHex(item.digest));
      digestSpan.title = item.digest;
      links.append(digestSpan);

      const validUrl = safeExplorerUrl(item.explorer);
      if (validUrl) {
        const a = el('a', null, 'Tx ' + shortHex(item.tx) + ' ↗');
        a.href = validUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.append(a);
      } else {
        const txSpan = el('span', 'mono', 'Tx ' + shortHex(item.tx));
        txSpan.title = item.tx;
        links.append(txSpan);
      }
      card.append(links);

      els.historyList.append(card);
    });

    hasHistory = true;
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
        window.setTimeout(function () {
          btn.textContent = 'Copy';
        }, 1400);
      }, function () {
        btn.textContent = 'Copy failed';
        window.setTimeout(function () {
          btn.textContent = 'Copy';
        }, 1400);
      });
    });
    return btn;
  }

  function renderAddresses(data) {
    const rows = [
      { label: 'Registry Contract', value: data.registry },
      { label: 'Sample Lender', value: data.lender },
      { label: 'Report Series', value: data.series }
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
    hasRefs = true;
  }

  async function loadFeed() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    const seq = ++fetchSeq;
    els.btnRefresh.disabled = true;
    els.btnRefresh.textContent = 'Checking…';
    els.liveError.hidden = true;
    clearLivePanel('Checking on-chain feed state…');

    const controller = new AbortController();
    activeController = controller;
    const timer = window.setTimeout(function () {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch('/api/feed', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal
      });
      if (seq !== fetchSeq) return;
      if (!res.ok) {
        throw new Error('Feed check failed (HTTP ' + String(res.status) + ').');
      }
      const data = await res.json();
      if (seq !== fetchSeq) return;

      const validationError = validatePayload(data);
      if (validationError) {
        throw new Error(validationError);
      }

      lastData = data;
      renderPills(data);
      renderCurrent(data);
      renderHistory(data.history);
      renderAddresses(data);
    } catch (err) {
      if (seq !== fetchSeq) return;
      const msg = err && err.name === 'AbortError'
        ? 'Feed check timed out. Current score cleared.'
        : (err && err.message ? err.message : 'Unable to reach /api/feed.');
      showLiveError(msg);
    } finally {
      window.clearTimeout(timer);
      if (activeController === controller) {
        activeController = null;
      }
      if (seq === fetchSeq) {
        els.btnRefresh.disabled = false;
        els.btnRefresh.textContent = 'Refresh';
      }
    }
  }

  els.btnRefresh.addEventListener('click', loadFeed);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      enforceCurrentFreshness();
      loadFeed();
    }
  });

  window.setInterval(function () {
    enforceCurrentFreshness();
    if (document.visibilityState !== 'hidden') {
      loadFeed();
    }
  }, AUTO_REFRESH_MS);

  loadFeed();
})();
