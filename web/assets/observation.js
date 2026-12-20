'use strict';

(() => {
  const $ = id => document.getElementById(id);

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function isIso(v) {
    return typeof v === 'string' && !Number.isNaN(Date.parse(v));
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function isNonNegInt(v) {
    return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  }

  function isNonNegNum(v) {
    return isFiniteNum(v) && v >= 0;
  }

  function isScore(v) {
    return isFiniteNum(v) && v >= 0 && v <= 100;
  }

  function validateSummary(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('摘要根对象无效。');
    }
    if (!isIso(data.started) || !isIso(data.until) || !isIso(data.asOf) || typeof data.finished !== 'boolean') {
      throw new Error('缺少有效的时间范围或 finished 布尔状态。');
    }
    const startedMs = Date.parse(data.started);
    const untilMs = Date.parse(data.until);
    const asOfMs = Date.parse(data.asOf);
    if (untilMs < startedMs) {
      throw new Error('目标截止时间早于开始时间。');
    }
    if (data.finished && asOfMs < untilMs) {
      throw new Error('观测标记为已结束，但最新采样时间早于目标截止时间。');
    }
    if (!Array.isArray(data.protocols)) {
      throw new Error('缺少 protocols 数组。');
    }
    for (const p of data.protocols) {
      if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name.trim() || typeof p.continuous !== 'boolean') {
        throw new Error('存在格式无效的协议监测项。');
      }
      for (const k of ['scans', 'errors', 'height', 'newActions', 'scoreChanges', 'received', 'acked']) {
        if (!isNonNegInt(p[k])) throw new Error(`协议 ${p.name} 的 ${k} 须为非负整数。`);
      }
      if (!isNonNegNum(p.maxGapSeconds)) {
        throw new Error(`协议 ${p.name} 的 maxGapSeconds 须为非负数。`);
      }
      if (p.expected !== null && p.expected !== undefined) {
        if (!isNonNegInt(p.expected)) throw new Error(`协议 ${p.name} 的 expected 须为非负整数。`);
        if (p.received > p.expected) throw new Error(`协议 ${p.name} 的已收批数超过应收批数。`);
      }
      if (p.acked > p.received) {
        throw new Error(`协议 ${p.name} 的已确认数超过已收数。`);
      }
      if (p.scoreAcked !== null && p.scoreAcked !== undefined) {
        if (!isNonNegInt(p.scoreAcked)) throw new Error(`协议 ${p.name} 的 scoreAcked 须为非负整数。`);
        if (p.scoreAcked > p.scoreChanges) throw new Error(`协议 ${p.name} 的已确认评分变化数超过评分变化数。`);
      }
      if (p.latencySeconds !== null && p.latencySeconds !== undefined && !isNonNegNum(p.latencySeconds)) {
        throw new Error(`协议 ${p.name} 的 latencySeconds 不能为负数或无效值。`);
      }
      for (const k of ['initialScore', 'latestScore']) {
        if (p[k] !== null && p[k] !== undefined && !isScore(p[k])) {
          throw new Error(`协议 ${p.name} 的 ${k} 须在 0 至 100 之间。`);
        }
      }
    }
    if (data.drills !== undefined) {
      if (!Array.isArray(data.drills)) throw new Error('drills 必须为数组。');
      for (const d of data.drills) {
        if (!d || typeof d !== 'object' || typeof d.name !== 'string' || typeof d.result !== 'string') {
          throw new Error('存在格式无效的演练项。');
        }
        if (d.seconds !== null && d.seconds !== undefined && !isNonNegNum(d.seconds)) {
          throw new Error(`演练 ${d.name} 的耗时 seconds 不能为负数或无效值。`);
        }
      }
    }
  }

  function formatUtc(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  }

  function formatSecondsExact(seconds) {
    if (seconds === null || seconds === undefined || !isNonNegNum(seconds)) return '—';
    const val = Number(seconds);
    if (val < 60) {
      const fixed = Number(val.toFixed(3));
      return `${fixed} 秒`;
    }
    const mins = Math.floor(val / 60);
    const rem = Number((val - mins * 60).toFixed(3));
    if (mins < 60) return rem ? `${mins} 分 ${rem} 秒` : `${mins} 分`;
    const hrs = Math.floor(mins / 60);
    const rMins = mins % 60;
    return rMins ? `${hrs} 小时 ${rMins} 分` : `${hrs} 小时`;
  }

  function formatNumber(n) {
    return isFiniteNum(n) ? n.toLocaleString('en-US') : '—';
  }

  function showError(msg) {
    const box = $('error-banner');
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.textContent = msg;
    box.hidden = false;
  }

  function addKv(dl, label, value) {
    dl.append(el('dt', label), el('dd', value));
  }

  function renderWindow(data) {
    const statusWrap = $('window-status');
    statusWrap.replaceChildren();
    if (data.finished) {
      statusWrap.append(el('span', '观测已结束', 'badge badge-ok'));
    } else if (Date.parse(data.asOf) > Date.parse(data.until)) {
      statusWrap.append(el('span', '未完成（已超截止时间）', 'badge badge-bad'));
    } else {
      statusWrap.append(el('span', '采集中', 'badge badge-warn'));
    }

    const timesWrap = $('window-times');
    timesWrap.replaceChildren();
    for (const [k, v] of [
      ['开始', formatUtc(data.started)],
      ['截止', formatUtc(data.until)],
      ['最新采样', formatUtc(data.asOf)],
    ]) {
      const span = el('span');
      span.append(el('strong', `${k}：`), document.createTextNode(v));
      timesWrap.append(span);
    }

    const protocols = data.protocols;
    const totalScans = protocols.reduce((acc, p) => acc + p.scans, 0);
    const totalErrors = protocols.reduce((acc, p) => acc + p.errors, 0);
    const totalActions = protocols.reduce((acc, p) => acc + p.newActions, 0);

    const metrics = $('window-metrics');
    metrics.replaceChildren();
    for (const [val, lbl] of [
      [formatNumber(protocols.length), '观测协议（个）'],
      [formatNumber(totalScans), '累计巡检（次）'],
      [totalErrors > 0 ? `${formatNumber(totalErrors)} 次异常` : `${formatNumber(totalActions)} 条新增`, totalErrors > 0 ? '巡检异常' : '链上新增记录'],
    ]) {
      const cell = el('div', null, 'metric-cell');
      cell.append(el('strong', val), document.createTextNode(lbl));
      metrics.append(cell);
    }
  }

  function renderProtocolCard(p) {
    const card = el('article', null, 'proto-card');

    const head = el('div', null, 'proto-head');
    head.append(
      el('h3', p.name, 'proto-name'),
      p.continuous
        ? el('span', '监测连续', 'badge badge-ok')
        : el('span', '存在中断或延迟', 'badge badge-warn')
    );
    card.append(head);

    const isGuardian = p.name.toLowerCase().includes('guardian');
    const hasInit = p.initialScore !== null && p.initialScore !== undefined;
    const hasLast = p.latestScore !== null && p.latestScore !== undefined;

    if (isGuardian) {
      card.append(el('div', '仅核对付款决定', 'proto-score-box proto-score-neutral'));
    } else if (!hasInit && !hasLast) {
      card.append(el('div', '未评级', 'proto-score-box proto-score-neutral'));
    } else if (p.initialScore === p.latestScore) {
      const note = p.scoreChanges > 0
        ? `期间变动 ${formatNumber(p.scoreChanges)} 次，首尾相同`
        : '观测期内无变动';
      card.append(el('div', `地址行为分：${p.latestScore} 分（${note}）`, 'proto-score-box'));
    } else {
      const initText = hasInit ? `${p.initialScore} 分` : '未评级';
      const lastText = hasLast ? `${p.latestScore} 分` : '未评级';
      card.append(el('div', `地址行为分：${initText} → ${lastText}`, 'proto-score-box'));
    }

    const kv = el('dl', null, 'kv-list');
    addKv(kv, '巡检次数', `${formatNumber(p.scans)} 次`);
    addKv(kv, '巡检异常', `${formatNumber(p.errors)} 次`);
    addKv(kv, '最大巡检间隔', formatSecondsExact(p.maxGapSeconds));
    addKv(kv, '最新区块高度', formatNumber(p.height));
    addKv(kv, '新增链上记录', `${formatNumber(p.newActions)} 条`);

    const hasExpected = isFiniteNum(p.expected);
    const expected = hasExpected ? p.expected : 0;
    const received = p.received;
    const acked = p.acked;
    const hasActivity = expected > 0 || received > 0 || p.newActions > 0 || p.scoreChanges > 0;

    if (!isGuardian && (p.scoreChanges > 0 || isFiniteNum(p.scoreAcked))) {
      const sa = isFiniteNum(p.scoreAcked) ? p.scoreAcked : 0;
      const unackedScore = Math.max(0, p.scoreChanges - sa);
      const scoreNotify = unackedScore > 0
        ? `${formatNumber(p.scoreChanges)} 次（已确认 ${formatNumber(sa)}，未确认 ${formatNumber(unackedScore)}）`
        : `${formatNumber(p.scoreChanges)} 次（已确认 ${formatNumber(sa)}）`;
      addKv(kv, '评分变化通知', scoreNotify);
    }

    if (!hasActivity) {
      addKv(kv, '通知送达', '未触发通知（不计作成功）');
      addKv(kv, '通知延迟', '未触发');
    } else {
      const missingRecv = hasExpected ? Math.max(0, expected - received) : 0;
      const missingAck = Math.max(0, received - acked);
      const parts = [];
      if (hasExpected) parts.push(`应收 ${formatNumber(expected)}`);
      parts.push(`已收 ${formatNumber(received)}`);
      parts.push(`已确认 ${formatNumber(acked)}`);
      const gaps = [];
      if (missingRecv > 0) gaps.push(`未收 ${formatNumber(missingRecv)}`);
      if (missingAck > 0) gaps.push(`未确认 ${formatNumber(missingAck)}`);
      addKv(kv, '通知送达', `${parts.join(' · ')}${gaps.length ? `（${gaps.join('，')}）` : ''}`);
      addKv(kv, '通知延迟', isFiniteNum(p.latencySeconds) ? formatSecondsExact(p.latencySeconds) : '未记录');
    }

    card.append(kv);
    return card;
  }

  function renderProtocols(data) {
    const grid = $('proto-grid');
    grid.replaceChildren();
    if (!data.protocols.length) {
      grid.append(el('div', '摘要中未包含协议监测记录。', 'empty-box'));
      return;
    }
    for (const p of data.protocols) {
      grid.append(renderProtocolCard(p));
    }
  }

  function badgeForDrill(resStr) {
    if (/未通过|不通过|失败|异常|fail/i.test(resStr)) return 'badge badge-bad';
    if (/未演练|未触发|跳过|待核|部分/i.test(resStr)) return 'badge';
    if (/通过|成功|符合|pass/i.test(resStr)) return 'badge badge-ok';
    return 'badge';
  }

  function renderDrills(data) {
    const listEl = $('drill-list');
    listEl.replaceChildren();
    const drills = Array.isArray(data.drills) ? data.drills : [];
    if (!drills.length) {
      listEl.append(el('div', '本次摘要未包含专项演练记录。', 'empty-box'));
      return;
    }

    for (const d of drills) {
      const card = el('div', null, 'drill-card');
      const head = el('div', null, 'drill-head');
      head.append(
        el('span', d.name, 'drill-name'),
        el('span', d.result, badgeForDrill(d.result))
      );

      const meta = el('div', null, 'drill-meta');
      if (d.scope) meta.append(el('span', `演练范围：${d.scope}`));
      if (isFiniteNum(d.seconds)) meta.append(el('span', `耗时：${formatSecondsExact(d.seconds)}`));

      card.append(head, meta);
      listEl.append(card);
    }
  }

  function renderReport(data) {
    validateSummary(data);
    showError('');
    $('empty-state').hidden = true;
    $('report-body').hidden = false;
    renderWindow(data);
    renderProtocols(data);
    renderDrills(data);
  }

  function clearRendered() {
    $('report-body').hidden = true;
    $('empty-state').hidden = false;
    $('window-status').replaceChildren();
    $('window-times').replaceChildren();
    $('window-metrics').replaceChildren();
    $('proto-grid').replaceChildren();
    $('drill-list').replaceChildren();
  }

  function readFile(file) {
    if (!file) return;
    $('file-name').textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        renderReport(parsed);
      } catch (err) {
        clearRendered();
        showError(`无法读取摘要文件：${err.message || 'JSON 解析失败'}`);
      }
    };
    reader.onerror = () => {
      clearRendered();
      showError('读取本地文件失败，请重试。');
    };
    reader.readAsText(file, 'utf-8');
  }

  $('file-input').addEventListener('change', event => {
    const file = event.target.files && event.target.files[0];
    if (file) readFile(file);
  });

  const dz = $('dropzone');
  dz.addEventListener('dragover', event => {
    event.preventDefault();
    dz.classList.add('loader-card-active');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('loader-card-active'));
  dz.addEventListener('drop', event => {
    event.preventDefault();
    dz.classList.remove('loader-card-active');
    const file = event.dataTransfer?.files?.[0];
    if (file) readFile(file);
  });
})();
