'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const EXPLORER_ORIGIN = 'https://www.explorer-testnet.me';
  const EXPLORER_PATH = '/en-US/transactions/';
  const EXPLORER_PREFIX = EXPLORER_ORIGIN + EXPLORER_PATH;
  const VALID_STATUSES = new Set(['Active', 'Revoked']);

  let liveSeq = 0;
  let liveBusy = false;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function isNonNegInt(n) {
    return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  }

  function isScore(n) {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
  }

  function isNonEmptyStr(s) {
    return typeof s === 'string' && s.trim().length > 0;
  }

  function safeExplorerUrl(raw) {
    if (typeof raw !== 'string' || !raw.startsWith(EXPLORER_PREFIX)) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.origin !== EXPLORER_ORIGIN || !parsed.pathname.startsWith(EXPLORER_PATH)) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  function shortHash(val) {
    const s = String(val ?? '');
    return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s;
  }

  function formatNum(n) {
    return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
  }

  function validateEvidence(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid evidence payload.');
    if (data.chainId !== 400) throw new Error('Unexpected chainId in recorded evidence.');
    if (!isScore(data.threshold)) throw new Error('Invalid lending threshold.');
    if (!isNonEmptyStr(data.subject) || !isNonEmptyStr(data.registry) || !isNonEmptyStr(data.lender) || !isNonEmptyStr(data.issuer)) {
      throw new Error('Missing required contract or subject addresses.');
    }
    if (!Array.isArray(data.steps) || !Array.isArray(data.deployments)) {
      throw new Error('Missing recorded steps or deployments.');
    }
    for (const s of data.steps) {
      if (!s || typeof s !== 'object' || !isNonEmptyStr(s.action) || !isNonNegInt(s.version) ||
          !VALID_STATUSES.has(s.status) || !isNonEmptyStr(s.decision) || !isNonNegInt(s.block)) {
        throw new Error('Malformed transaction history step.');
      }
      if (s.score !== null && s.score !== undefined && !isScore(s.score)) {
        throw new Error('Invalid score in transaction history.');
      }
    }
  }

  function validateLive(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid live status payload.');
    if (data.chainId !== 400) throw new Error('Live read returned unexpected chainId.');
    if (!isNonNegInt(data.block) || data.block === 0) throw new Error('Invalid block number.');
    if (typeof data.verified !== 'boolean') throw new Error('Missing verified flag.');
    if (!VALID_STATUSES.has(data.status)) throw new Error('Invalid registry status.');
    if (!isNonNegInt(data.version)) throw new Error('Invalid version number.');
    if (!isNonEmptyStr(data.subject) || !isNonEmptyStr(data.registry) || !isNonEmptyStr(data.lender) || !isNonEmptyStr(data.decision)) {
      throw new Error('Incomplete live registry fields.');
    }
    if (data.verified && data.status === 'Active' && !isScore(data.score)) {
      throw new Error('Verified active record is missing a valid score.');
    }
    if (data.score !== null && data.score !== undefined && !isScore(data.score)) {
      throw new Error('Out-of-range score returned.');
    }
  }

  function decisionBadge(decision) {
    const text = String(decision || '—');
    if (text === 'Meets threshold') return el('span', text, 'badge badge-ok');
    if (text === 'Below threshold') return el('span', text, 'badge badge-warn');
    if (text === 'Unavailable') return el('span', text, 'badge badge-bad');
    return el('span', text, 'badge');
  }

  function statusBadge(status) {
    if (status === 'Active') return el('span', 'Active', 'badge badge-ok');
    if (status === 'Revoked') return el('span', 'Revoked', 'badge badge-bad');
    return el('span', String(status || '—'), 'badge');
  }

  function makeTxLink(label, url, hashFallback) {
    const safe = safeExplorerUrl(url);
    if (safe) {
      const a = el('a', `${label} ↗`);
      a.href = safe;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }
    return el('span', `${label}: ${shortHash(hashFallback)}`, 'mono');
  }

  function makeAddressRow(label, address) {
    const row = el('div', null, 'addr-row');
    const meta = el('div', null, 'addr-meta');
    meta.append(el('span', label, 'addr-label'), el('span', address || '—', 'mono'));
    row.append(meta);

    if (address) {
      const copyBtn = el('button', 'Copy', 'btn btn-xs');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(address);
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
        } catch {
          copyBtn.textContent = 'Select';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
        }
      });
      row.append(copyBtn);
    }
    return row;
  }

  function addKv(dl, label, value, mono = false) {
    dl.append(el('dt', label), el('dd', value ?? '—', mono ? 'mono' : ''));
  }

  function renderEvidence(data) {
    validateEvidence(data);
    $('pill-chain').textContent = `ME EVM testnet · ${data.chainId}`;
    $('pill-threshold').textContent = `Lending threshold ${data.threshold}`;

    const stepsList = $('steps-list');
    stepsList.replaceChildren();
    if (!data.steps.length) {
      stepsList.append(el('p', 'No transactions recorded.', 'panel-sub'));
    } else {
      for (const [idx, step] of data.steps.entries()) {
        const card = el('div', null, 'step-card');
        card.dataset.action = step.action;

        const top = el('div', null, 'step-top');
        const title = el('div', null, 'step-title');
        title.append(
          el('span', `${idx + 1}. ${step.action}`),
          el('span', `v${step.version}`, 'badge'),
          statusBadge(step.status)
        );
        top.append(title, decisionBadge(step.decision));

        const metrics = el('div', null, 'step-metrics');
        const scoreText = (step.status === 'Revoked' || step.score === null || step.score === undefined)
          ? 'Score unavailable'
          : `Score ${step.score}${step.grade ? ` · ${step.grade}` : ''}`;
        metrics.append(
          el('span', scoreText, 'step-score'),
          el('span', `Block ${formatNum(step.block)}`)
        );
        if (step.digest) metrics.append(el('span', `Digest ${shortHash(step.digest)}`));

        const links = el('div', null, 'step-links');
        links.append(
          makeTxLink('Registry tx', step.explorer, step.tx),
          makeTxLink('Lender check tx', step.checkExplorer, step.checkTx)
        );

        card.append(top, metrics, links);
        stepsList.append(card);
      }
    }

    $('addr-list').replaceChildren(
      makeAddressRow('Test Subject', data.subject),
      makeAddressRow('Registry Contract', data.registry),
      makeAddressRow('Sample Lender', data.lender),
      makeAddressRow('Test Issuer', data.issuer)
    );

    const deployList = $('deploy-list');
    deployList.replaceChildren();
    for (const dep of data.deployments) {
      const item = el('div', null, 'deploy-item');
      const left = el('div');
      left.append(
        el('strong', dep.name || 'Contract'),
        el('div', `Block ${formatNum(dep.block)}`, 'deploy-meta')
      );
      item.append(left, makeTxLink('Deploy tx', dep.explorer, dep.tx));
      deployList.append(item);
    }
  }

  function clearLiveResult(errorMsg) {
    $('live-body').hidden = true;
    $('live-score-box').replaceChildren();
    $('live-kv').replaceChildren();
    const errBox = $('live-error');
    if (errorMsg) {
      $('live-placeholder').hidden = true;
      errBox.textContent = errorMsg;
      errBox.hidden = false;
    } else {
      errBox.textContent = '';
      errBox.hidden = true;
    }
  }

  function renderLiveState(data) {
    validateLive(data);
    $('live-error').hidden = true;
    $('live-placeholder').hidden = true;
    $('live-body').hidden = false;

    const scoreBox = $('live-score-box');
    scoreBox.replaceChildren();
    scoreBox.dataset.status = data.status;

    const isVerifiedActive = data.verified === true && data.status === 'Active';
    const row = el('div', null, 'live-score-row');

    if (isVerifiedActive) {
      const gradeEl = el('span', data.grade || '', 'live-grade');
      if (data.grade) gradeEl.dataset.grade = data.grade;
      row.append(gradeEl, el('span', String(data.score), 'live-value'));
      scoreBox.append(row);
    } else if (data.status === 'Revoked') {
      row.append(statusBadge('Revoked'), el('span', 'Score unavailable', 'live-value-muted'));
      scoreBox.append(row, el('p', 'The lender can no longer use this score.', 'live-summary'));
    } else {
      row.append(statusBadge(data.status), el('span', 'Score unavailable', 'live-value-muted'));
      scoreBox.append(row, el('p', 'Score did not pass on-chain verification.', 'live-summary'));
    }

    const decRow = el('div', null, 'live-decision');
    decRow.append(decisionBadge(data.decision));
    if (isVerifiedActive) {
      decRow.append(el('span', 'Verified active', 'badge badge-ok'));
    } else if (data.status === 'Revoked' && data.verified === false) {
      decRow.append(el('span', 'verify() = false (expected)', 'badge'));
    }
    scoreBox.append(decRow);

    const kv = $('live-kv');
    kv.replaceChildren();
    addKv(kv, 'Status', data.status);
    addKv(kv, 'Version', `v${data.version}`);
    addKv(kv, 'Block', formatNum(data.block));
    addKv(kv, 'Chain ID', formatNum(data.chainId));
    addKv(kv, 'Subject', shortHash(data.subject), true);
  }

  async function loadEvidence() {
    const errEl = $('history-error');
    errEl.hidden = true;
    try {
      const res = await fetch('/registry-evidence.json', {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`Unable to load transaction history (HTTP ${res.status}).`);
      const data = await res.json();
      renderEvidence(data);
    } catch (err) {
      $('steps-list').replaceChildren();
      errEl.textContent = err.message || 'Failed to load transaction history.';
      errEl.hidden = false;
    }
  }

  async function checkOnChain() {
    if (liveBusy) return;
    liveBusy = true;
    const seq = ++liveSeq;
    const btn = $('btn-check-chain');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    clearLiveResult('');
    $('live-placeholder').textContent = 'Checking on chain…';
    $('live-placeholder').hidden = false;

    try {
      const res = await fetch('/api/registry', {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      if (seq !== liveSeq) return;
      if (!res.ok) throw new Error(data?.error || `On-chain check failed (HTTP ${res.status}).`);
      renderLiveState(data);
    } catch (err) {
      if (seq !== liveSeq) return;
      const msg = (err?.name === 'TimeoutError' || err?.name === 'AbortError')
        ? 'On-chain check timed out. Historical transactions remain available.'
        : `${err.message || 'On-chain check failed.'} Historical transactions remain available.`;
      clearLiveResult(msg);
    } finally {
      if (seq === liveSeq) {
        liveBusy = false;
        btn.disabled = false;
        btn.textContent = 'Check on chain';
      }
    }
  }

  $('btn-check-chain').addEventListener('click', () => void checkOnChain());

  void loadEvidence();
  void checkOnChain();
})();
