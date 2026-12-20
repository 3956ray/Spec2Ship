'use strict';

(() => {
  const field = id => document.getElementById(id);
  const sampleButtons = Array.from(document.querySelectorAll('.sample-btn'));
  const blobUrls = [];
  let requestSeq = 0;
  let liveController = null;

  const EXAMPLE_RILLO_ADDRESS = 'me15703aqlkxhv93uacfez403hwzpn5y2883aaplt';
  const EXAMPLE_GUARDIAN_HASHES = [
    '0xdfdb543611ee60a24d6e73eda616a23d76e8dffe45f395b4fbde91abe3ebe9e5',
    '0x7294b82e31ef2733751aabef60acdb848b55678da9e17f0c544f1224b558bbb6',
    '0x670031357cdc79f3c3e3ae307655e137bb468c3f19226707ce97c6e75a8c5940',
  ];

  function el(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function setNotice(text, failed = false) {
    const node = field('notice');
    node.textContent = text;
    node.classList.toggle('fail', failed);
  }

  function revokeUrls() {
    for (const url of blobUrls.splice(0)) URL.revokeObjectURL(url);
  }

  function clearResults() {
    requestSeq++;
    liveController?.abort();
    liveController = null;
    if (field('live-cancel')) field('live-cancel').hidden = true;
    if (field('live-submit')) field('live-submit').disabled = false;
    revokeUrls();
    field('results').hidden = true;
    field('downloads').replaceChildren();
    field('proto-warnings').hidden = true;
    field('proto-warnings').replaceChildren();
    field('proto-findings-box').hidden = true;
    field('proto-findings').replaceChildren();
    field('proto-dimensions').hidden = true;
    field('proto-dimensions').replaceChildren();
    field('proto-formula').hidden = true;
    field('proto-formula').textContent = '';
    field('proto-score-plate').classList.remove('is-graded');
    field('proto-score-plate').removeAttribute('aria-label');
    field('proto-score-headline').hidden = false;
    field('proto-score-headline').textContent = '';
    field('proto-score-grade').hidden = true;
    field('proto-score-grade').textContent = '';
    field('proto-score-grade').removeAttribute('aria-label');
    delete field('proto-score-grade').dataset.grade;
    field('proto-score-value').textContent = '—';
    field('proto-score-text').textContent = '';
    field('proto-control').hidden = true;
    field('proto-control-grid').replaceChildren();
    field('proto-control-note').textContent = '';
    field('proto-identity').replaceChildren();
  }

  function makeDownloadLink(filename, label, content, mime) {
    const blob = content instanceof Uint8Array
      ? new Blob([content], { type: mime })
      : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    blobUrls.push(url);
    const link = el('a', label);
    link.href = url;
    link.download = filename;
    return link;
  }

  function addKv(container, key, value, mono = false) {
    const dt = el('dt', key);
    const dd = el('dd', value);
    if (mono) dd.className = 'mono';
    container.append(dt, dd);
  }

  function renderProtocolSummary(protocol, previewToken) {
    const rows = Array.isArray(protocol.rows) ? protocol.rows : [];
    const outcomes = protocol.outcomes || {};
    const score = protocol.score || {};
    const isGuardian = protocol.name === 'ME Guardian';
    const totalCount = outcomes.total ?? rows.length;
    const successCount = outcomes.successes ?? 0;
    const deniedCount = outcomes.denied ?? 0;
    const failedCount = outcomes.failed ?? 0;

    field('report-heading').textContent = isGuardian ? 'ME Guardian 报告' : 'Rillo 地址行为报告';
    field('proto-subject').textContent = protocol.subject || '—';
    const roleBadge = field('proto-role-badge');
    if (protocol.identity?.role) {
      roleBadge.textContent = protocol.identity.role;
      roleBadge.hidden = false;
    } else {
      roleBadge.textContent = '';
      roleBadge.hidden = true;
    }
    field('proto-scope').textContent = `${protocol.name || '协议'} · ${protocol.networkLabel || 'ME Hub'} · ${protocol.scope || '—'}`;
    field('proto-cutoff').textContent = `数据截至：${protocol.cutoff || '—'}${protocol.partial ? '（部分记录未能完整读取）' : ''}${failedCount ? ` · 失败 ${failedCount} 条` : ''}`;

    const plateEl = field('proto-score-plate');
    const headlineEl = field('proto-score-headline');
    const gradeEl = field('proto-score-grade');
    const hasGrade = Boolean(score.grade && ['A', 'B', 'C', 'D', 'F'].includes(score.grade) &&
      score.points !== null && score.points !== undefined);
    if (hasGrade) {
      plateEl.classList.add('is-graded');
      plateEl.setAttribute('aria-label', score.headline || '地址行为分');
      headlineEl.textContent = '';
      headlineEl.hidden = true;
      gradeEl.textContent = score.grade;
      gradeEl.dataset.grade = score.grade;
      gradeEl.setAttribute('aria-label', score.label || `${score.grade} 级`);
      gradeEl.hidden = false;
      field('proto-score-value').textContent = `${score.points}%`;
      field('proto-score-text').textContent = score.reason || '';
    } else {
      plateEl.classList.remove('is-graded');
      plateEl.removeAttribute('aria-label');
      headlineEl.textContent = score.headline || '评估结论';
      headlineEl.hidden = false;
      gradeEl.textContent = '';
      gradeEl.removeAttribute('aria-label');
      delete gradeEl.dataset.grade;
      gradeEl.hidden = true;
      field('proto-score-value').textContent = score.summary || '—';
      field('proto-score-text').textContent = isGuardian
        ? (score.reason || '')
        : [score.label, score.reason].filter(Boolean).join(' · ');
    }

    field('count-total').textContent = String(totalCount);
    field('count-success').textContent = String(successCount);
    field('label-success').textContent = isGuardian ? '付款' : '成功';
    field('count-denied').textContent = String(deniedCount);

    const findings = Array.isArray(protocol.findings) ? protocol.findings.slice(0, 3) : [];
    if (findings.length) {
      field('proto-findings').replaceChildren(...findings.map(f => el('li', `${f.id} ${f.text}`)));
      field('proto-findings-box').hidden = false;
    } else {
      field('proto-findings-box').hidden = true;
    }

    const warnings = Array.isArray(protocol.warnings) ? protocol.warnings : [];
    const warnBox = field('proto-warnings');
    if (warnings.length) {
      warnBox.replaceChildren(...warnings.map(w => el('li', w)));
      warnBox.hidden = false;
    } else {
      warnBox.hidden = true;
    }

    const dims = Array.isArray(score.dimensions) ? score.dimensions : [];
    const dimBox = field('proto-dimensions');
    if (dims.length) {
      dimBox.replaceChildren(...dims.map(d => {
        const card = el('div', '', 'wb-dim-card');
        const head = el('div', '', 'wb-dim-head');
        let rightText = '';
        if (!isGuardian) {
          const ptsText = d.points !== null && d.points !== undefined
            ? `${d.points} 分`
            : (d.pending?.length ? '待核' : '不适用');
          rightText = `权重 ${d.weight ?? 0}% · ${ptsText}`;
        }
        head.append(el('span', d.name || ''), el('span', rightText));
        card.append(head, el('div', d.detail || '—'));
        return card;
      }));
      dimBox.hidden = false;
    } else {
      dimBox.hidden = true;
    }

    const formulaEl = field('proto-formula');
    if (!isGuardian && score.formula) {
      formulaEl.textContent = score.formula;
      formulaEl.hidden = false;
    } else {
      formulaEl.textContent = '';
      formulaEl.hidden = true;
    }

    const ctrl = protocol.control;
    if (ctrl && ctrl.total > 0) {
      field('proto-control-title').textContent = isGuardian ? '四项观察与场景核对' : '所选场景核对';
      const cells = [
        [`${ctrl.matched ?? 0} / ${ctrl.total}`, '符合预期'],
        [String(ctrl.allowed ?? 0), '放行'],
        [String(ctrl.blocked ?? 0), '拦截'],
        [String(ctrl.falseAllow ?? 0), '误放'],
        [String(ctrl.falseDeny ?? 0), '误拒'],
        [String(ctrl.unknown ?? 0), '待核'],
      ].map(([val, lbl]) => {
        const box = el('div');
        box.append(el('strong', val), document.createTextNode(lbl));
        return box;
      });
      field('proto-control-grid').replaceChildren(...cells);
      field('proto-control-note').textContent = ctrl.note || '';
      field('proto-control').hidden = false;
    } else {
      field('proto-control').hidden = true;
    }

    const idBox = field('proto-identity');
    idBox.replaceChildren();
    const id = protocol.identity || {};
    addKv(idBox, '主体角色', id.role || '—');
    addKv(idBox, '授权说明', id.label || '—');
    if (id.contract) addKv(idBox, '协议合约', id.contract, true);
    if (id.owner) addKv(idBox, '持有人', id.owner, true);
    if (id.signer) addKv(idBox, '签名地址', id.signer, true);
    if (id.registry) addKv(idBox, '注册合约', id.registry, true);
    if (id.agentId) addKv(idBox, '应用内编号', id.agentId, true);

    const dlArea = field('downloads');
    dlArea.replaceChildren();
    if (previewToken) {
      const langSel = document.createElement('select');
      langSel.className = 'export-lang';
      langSel.setAttribute('aria-label', '导出报告语言');
      for (const [val, label] of [['en', 'English'], ['zh-CN', '中文']]) {
        const opt = el('option', label);
        opt.value = val;
        langSel.append(opt);
      }

      const btn = el('button', '生成交互报告与 PDF');
      btn.type = 'button';
      const target = el('div', '', 'actions');
      const seq = requestSeq;
      let previewSeq = 0;

      langSel.addEventListener('change', () => {
        previewSeq++;
        revokeUrls();
        target.replaceChildren();
        btn.disabled = false;
        btn.textContent = '生成交互报告与 PDF';
      });

      btn.onclick = async () => {
        const pSeq = ++previewSeq;
        const lang = langSel.value;
        btn.disabled = true;
        btn.textContent = '正在生成…';
        revokeUrls();
        target.replaceChildren();
        try {
          const response = await fetch('/api/preview', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token: previewToken, lang }),
            redirect: 'error',
          });
          const pair = await response.json();
          if (seq !== requestSeq || pSeq !== previewSeq) return;
          if (!response.ok) throw Error(pair.error || '生成试阅件失败。');

          const base = typeof pair.basename === 'string' && pair.basename.trim()
            ? pair.basename.trim()
            : '指定地址风险护照';

          const htmlBytes = Uint8Array.from(atob(pair.html), c => c.charCodeAt(0));
          const pdfBytes = Uint8Array.from(atob(pair.pdf), c => c.charCodeAt(0));
          const htmlUrl = URL.createObjectURL(new Blob([htmlBytes], { type: 'text/html;charset=utf-8' }));
          const pdfUrl = URL.createObjectURL(new Blob([pdfBytes], { type: 'application/pdf' }));
          blobUrls.push(htmlUrl, pdfUrl);

          const openHtml = el('a', '打开交互报告 ↗');
          openHtml.href = htmlUrl;
          openHtml.target = '_blank';
          openHtml.rel = 'noopener';

          const dlHtml = el('a', '下载 HTML');
          dlHtml.href = htmlUrl;
          dlHtml.download = `${base}.html`;

          const dlPdf = el('a', '下载配套 PDF');
          dlPdf.href = pdfUrl;
          dlPdf.download = `${base}.pdf`;

          const dlTrust = makeDownloadLink(
            'trust.json',
            '内部验证清单',
            JSON.stringify(pair.trust ?? {}, null, 2),
            'application/json;charset=utf-8'
          );

          const openPdf = el('a', '打开 PDF ↗');
          openPdf.href = pdfUrl;
          openPdf.target = '_blank';
          openPdf.rel = 'noopener';
          target.replaceChildren(openHtml, openPdf, dlHtml, dlPdf, dlTrust);
          btn.disabled = false;
          btn.textContent = '重新生成交互报告与 PDF';
        } catch (err) {
          if (seq !== requestSeq || pSeq !== previewSeq) return;
          btn.disabled = false;
          btn.textContent = '重新生成试阅件';
          target.textContent = err.message || '生成失败。';
        }
      };
      dlArea.append(
        langSel,
        btn,
        el('p', '请将 HTML 与 PDF 原名存入同一文件夹。内部验证清单另行保管。', 'rule'),
        target
      );
    }

    field('results').hidden = false;
  }

  async function loadSample(sampleName, activeBtn) {
    for (const btn of sampleButtons) {
      btn.setAttribute('aria-pressed', btn === activeBtn ? 'true' : 'false');
    }
    clearResults();
    const seq = requestSeq;
    setNotice(`正在加载样本「${activeBtn.querySelector('strong')?.textContent || sampleName}」…`);
    try {
      const response = await fetch('/api/protocol', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sample: sampleName }),
        redirect: 'error',
      });
      const data = await response.json();
      if (seq !== requestSeq) return;
      if (!response.ok) throw Error(data.error || '加载协议样本失败。');
      if (!data.protocol) throw Error('返回结果缺少 protocol 数据。');
      renderProtocolSummary(data.protocol, data.previewToken);
      setNotice(`已加载「${data.protocol.name || sampleName}」样本，可点击下方按钮生成交互报告与 PDF。`);
    } catch (err) {
      if (seq === requestSeq) setNotice(err.message || '加载失败。', true);
    }
  }

  for (const btn of sampleButtons) {
    btn.addEventListener('click', () => loadSample(btn.dataset.sample, btn));
  }

  function syncLiveMode() {
    const kind = field('live-kind').value;
    field('live-addr-wrap').hidden = kind !== 'agent';
    field('live-hashes-wrap').hidden = kind !== 'guardian';
  }

  function expireStaleLive(message) {
    for (const btn of sampleButtons) btn.setAttribute('aria-pressed', 'false');
    clearResults();
    setNotice(message);
  }

  field('live-kind').addEventListener('change', () => {
    syncLiveMode();
    expireStaleLive('已切换实时查询协议，旧结果已清空。');
  });

  for (const id of ['live-address', 'live-hashes', 'live-erc-id']) {
    field(id).addEventListener('input', () => {
      expireStaleLive('实时查询参数已更改，旧结果已清空。');
    });
  }

  field('live-fill').addEventListener('click', () => {
    const kind = field('live-kind').value;
    if (kind === 'agent') {
      field('live-address').value = EXAMPLE_RILLO_ADDRESS;
    } else {
      field('live-hashes').value = EXAMPLE_GUARDIAN_HASHES.join('\n');
    }
    expireStaleLive('已填入测试网示例参数，点击“发起测试网实时查询”开始查询。');
  });

  field('live-cancel').addEventListener('click', () => {
    clearResults();
    setNotice('已取消本次实时查询。');
  });

  field('live-form').addEventListener('submit', async event => {
    event.preventDefault();
    for (const btn of sampleButtons) btn.setAttribute('aria-pressed', 'false');
    clearResults();

    const kind = field('live-kind').value;
    const rawId = field('live-erc-id').value.trim();
    if (rawId && !/^\d+$/.test(rawId)) {
      setNotice('ERC-8004 登记编号须为十进制正整数。', true);
      return;
    }

    const body = { sample: kind };
    if (rawId) body.id = rawId;

    if (kind === 'agent') {
      const address = field('live-address').value.trim();
      if (!address) {
        setNotice('请输入 ME Hub 测试网地址（me1…）。', true);
        return;
      }
      body.address = address;
    } else {
      const hashes = field('live-hashes').value
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);
      if (!hashes.length || hashes.length > 20) {
        setNotice('请输入 1 至 20 笔交易哈希，每行一笔。', true);
        return;
      }
      body.hashes = hashes;
    }

    const seq = requestSeq;
    liveController = new AbortController();
    field('live-submit').disabled = true;
    field('live-cancel').hidden = false;
    setNotice('正在连接 ME Hub 测试网只读查询，请稍候…');

    try {
      const response = await fetch('/api/protocol', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: liveController.signal,
        redirect: 'error',
      });
      const data = await response.json();
      if (seq !== requestSeq) return;
      if (!response.ok) throw Error(data.error || '测试网实时查询失败。');
      if (!data.protocol) throw Error('返回结果缺少 protocol 数据。');
      renderProtocolSummary(data.protocol, data.previewToken);
      setNotice(`已完成「${data.protocol.name || kind}」测试网实时查询，可点击下方按钮生成交互报告与 PDF。`);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (seq === requestSeq) setNotice(err.message || '实时查询失败。', true);
    } finally {
      if (seq === requestSeq) {
        liveController = null;
        field('live-submit').disabled = false;
        field('live-cancel').hidden = true;
      }
    }
  });

  syncLiveMode();

  field('erc-form').addEventListener('submit', async event => {
    event.preventDefault();
    const raw = field('erc-id').value.trim();
    const num = Number(raw);
    const statusEl = field('erc-status');
    const resultEl = field('erc-result');
    resultEl.hidden = true;
    resultEl.replaceChildren();

    if (!raw || !Number.isSafeInteger(num) || num <= 0) {
      statusEl.textContent = '请输入有效的正整数 Agent 编号。';
      statusEl.classList.add('fail');
      return;
    }

    field('erc-submit').disabled = true;
    statusEl.classList.remove('fail');
    statusEl.textContent = '正在查询外部 ERC-8004 登记信息…';
    try {
      const response = await fetch(`/api/identity?id=${encodeURIComponent(String(num))}`, {
        cache: 'no-store',
        redirect: 'error',
      });
      const data = await response.json();
      if (!response.ok) {
        throw Error(data.error || '外部 ERC-8004 查询不可用。');
      }
      if (data.chainId !== undefined && data.chainId !== null && data.chainId !== '') {
        addKv(resultEl, '外部链编号', String(data.chainId));
      }
      if (data.registry) addKv(resultEl, '登记合约', data.registry, true);
      if (data.agentId !== undefined && data.agentId !== null && data.agentId !== '') {
        addKv(resultEl, 'Agent 编号', String(data.agentId), true);
      }
      if (data.owner) addKv(resultEl, '持有人', data.owner, true);
      if (data.wallet) addKv(resultEl, '收款地址', data.wallet, true);
      if (data.block !== undefined && data.block !== null && data.block !== '') {
        addKv(resultEl, '登记区块', String(data.block));
      }
      resultEl.hidden = false;
      statusEl.textContent = '已取得外部登记信息（仅作外部登记展示，不构成绑定或自动化证明）。';
    } catch (err) {
      statusEl.textContent = err.message || '外部 ERC-8004 查询不可用。';
      statusEl.classList.add('fail');
    } finally {
      field('erc-submit').disabled = false;
    }
  });
})();
