(() => {
  const dataEl = document.getElementById('protocol-data');
  if (!dataEl) return;
  const payload = JSON.parse(dataEl.textContent || '{}');
  const t = (zh,en) => document.documentElement.lang==='en' ? en : zh;
  const rows = JSON.parse(document.getElementById('display-rows').textContent)
    .map((row,i)=>({...row,proof:payload.rows[i].proof}));
  const protocolName = payload.protocol?.name || '';
  // Blob previews have no sibling file. The workbench supplies the PDF link instead.
  if (globalThis.location?.protocol === 'blob:') document.querySelector('.pdf-link')?.remove();

  const tabs = Array.from(document.querySelectorAll('.tab-rail [role="tab"]'));
  const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  function activateTab(tabId) {
    for (const tab of tabs) {
      const active = tab.dataset.tab === tabId;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    }
    for (const panel of panels) {
      panel.hidden = panel.id !== tabId;
    }
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => activateTab(tab.dataset.tab));
    tab.addEventListener('keydown', event => {
      if (!tabs.length) return;
      const idx = tabs.indexOf(tab);
      let nextIdx = -1;
      if (event.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        event.preventDefault();
        const nextTab = tabs[nextIdx];
        activateTab(nextTab.dataset.tab);
        nextTab.focus();
      }
    });
  }

  const searchEl = document.getElementById('search');
  const resultEl = document.getElementById('filter-result');
  const chainEl = document.getElementById('filter-chain');
  const actionEl = document.getElementById('filter-action');
  const resetEl = document.getElementById('reset');
  const countEl = document.getElementById('count');
  const listEl = document.getElementById('list');

  function esc(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function toneForResult(result) {
    if (result === '成功') return 'ok';
    if (result === '拒绝') return 'warn';
    if (result === '失败') return 'bad';
    if (result === '待核') return 'warn';
    return 'neutral';
  }

  function toneForChain(chain) {
    if (chain === '成功') return 'ok';
    if (chain === '失败') return 'bad';
    return 'warn';
  }

  function fmtUtc(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  }

  function shortHash(value) {
    const s = String(value ?? '');
    return s.length > 20 ? s.slice(0, 10) + '…' + s.slice(-6) : s;
  }

  function urlLabel(url) {
    const s = String(url ?? '');
    if (protocolName === 'ME Guardian' || s.includes('/verify') || s.includes('verifier')) {
      return t('查看回执 ↗','View receipt ↗');
    }
    return t('查看原交易 ↗','View transaction ↗');
  }

  function renderRows() {
    if (!listEl) return;
    const q = (searchEl?.value || '').trim().toLowerCase();
    const resFilter = resultEl?.value || '';
    const chainFilter = chainEl?.value || '';
    const actionFilter = actionEl?.value || '';

    const isExactRowId = /^t\d{2,}$/.test(q);
    const filtered = rows.filter(row => {
      if (resFilter && row.result !== resFilter) return false;
      if (chainFilter && row.chain !== chainFilter) return false;
      if (actionFilter && row.action !== actionFilter) return false;
      if (!q) return true;
      if (isExactRowId) return String(row.id || '').toLowerCase() === q;
      const hay = [
        row.id,
        row.txHash,
        row.actor,
        row.relay,
        row.contract,
        row.action,
        row.detail,
        row.review,
        row.result,
        row.resultText,
        row.chainText,
        row.role,
        row.authorization,
        String(row.height ?? ''),
        row.proof ? JSON.stringify(row.proof) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (countEl) {
      countEl.textContent = t(`显示 ${filtered.length} / ${rows.length} 条记录`, `Showing ${filtered.length} of ${rows.length} records`);
    }

    if (!filtered.length) {
      listEl.innerHTML = `<p class="note">${t("没有匹配的交易，请调整筛选条件或清空。","No matches. Change the filters or select Reset.")}</p>`;
      return;
    }

    listEl.innerHTML = filtered
      .map(row => {
        const txLink = row.url
          ? `<a href="${esc(row.url)}" target="_blank" rel="noopener">${urlLabel(row.url)}</a>`
          : `<span class="mono">${esc(shortHash(row.txHash))}</span>`;
        const proofJson = row.proof ? JSON.stringify(row.proof, null, 2) : t('无附加凭据','No additional records');
        return `<article class="entry-card">
          <div class="entry-top">
            <div class="entry-title">
              <span>${esc(row.id)}</span>
              <span>${esc(row.action)}</span>
              <span class="badge" data-tone="${toneForResult(row.result)}">${t("业务 · ","Outcome · ")}${esc(row.resultText)}</span>
              <span class="badge" data-tone="${toneForChain(row.chain)}">${t("链上 · ","Chain · ")}${esc(row.chainText)}</span>
            </div>
            <div>${txLink}</div>
          </div>
          <div class="entry-sub">
            <span>${esc(fmtUtc(row.time))} · ${t("区块","Block")} ${esc(row.height)} · ${esc(row.role)}</span>
            <span>${esc(row.detail)}</span>
          </div>
          ${row.review ? `<div class="entry-review">${t("说明 · ","Note · ")}${esc(row.review)}</div>` : ''}
          <details class="row-detail">
            <summary>${t("交易详情","Transaction details")}</summary>
            <dl class="detail-kv">
              <dt>${t("结果","Outcome")}</dt><dd>${esc(row.detail)}</dd>
              ${row.review ? `<dt>${t("说明","Note")}</dt><dd>${esc(row.review)}</dd>` : ''}
              <dt>${t("授权","Authorization")}</dt><dd>${esc(row.authorization || '—')}</dd>
              <dt>${t("角色","Role")}</dt><dd>${esc(row.role || '—')}</dd>
              <dt>${t("操作地址","Actor")}</dt><dd class="mono">${esc(row.actor || '—')}</dd>
              ${row.relay ? `<dt>${t("中继地址","Relay")}</dt><dd class="mono">${esc(row.relay)}</dd>` : ''}
              ${row.contract ? `<dt>${t("合约","Contract")}</dt><dd class="mono">${esc(row.contract)}</dd>` : ''}
              ${row.proof?.approvedRecipient ? `<dt>${t("核准收款地址","Approved recipient")}</dt><dd class="mono">${esc(row.proof.approvedRecipient)}</dd>` : ''}
              ${row.proof?.recipient ? `<dt>${t("申请收款地址","Requested recipient")}</dt><dd class="mono">${esc(row.proof.recipient)}</dd>` : ''}
              <dt>${t("交易哈希","Transaction hash")}</dt><dd class="mono">${esc(row.txHash || '—')}</dd>
            </dl>
            <details class="row-detail" style="margin-top:8px">
              <summary>${t("原始记录","Source record")}</summary>
              <pre class="proof-pre">${esc(proofJson)}</pre>
            </details>
          </details>
        </article>`;
      })
      .join('');
  }

  for (const el of [searchEl, resultEl, chainEl, actionEl]) {
    if (el) el.addEventListener('input', renderRows);
  }
  if (resetEl) {
    resetEl.addEventListener('click', () => {
      if (searchEl) searchEl.value = '';
      if (resultEl) resultEl.value = '';
      if (chainEl) chainEl.value = '';
      if (actionEl) actionEl.value = '';
      renderRows();
    });
  }

  document.addEventListener('click', event => {
    const chip = event.target.closest('[data-jump-id]');
    if (!chip) return;
    const id = chip.getAttribute('data-jump-id') || '';
    activateTab('ledger');
    if (searchEl) searchEl.value = id;
    if (resultEl) resultEl.value = '';
    if (chainEl) chainEl.value = '';
    if (actionEl) actionEl.value = '';
    renderRows();
    document.getElementById('ledger')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const exportBtn = document.getElementById('export-protocol-json');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${payload.reportId || 'protocol-report'}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  renderRows();
})();
