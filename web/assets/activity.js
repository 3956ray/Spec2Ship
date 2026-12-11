'use strict';

(() => {
  const field = id => document.getElementById(id);
  const categories = new Map([
    ['funds', '资金收付'], ['identity', '身份与授权'], ['staking', '质押与治理'],
    ['protocol', '合约与协议操作'], ['unclassified', '待分类'],
  ]);
  const outcomes = new Map([['confirmed', '链上执行已核实'], ['failed', '链上执行失败'], ['unknown', '执行结果待核']]);
  const pageSize = 20;
  const urls = [];
  let enabled = false;
  let maxBlocks = 30;
  let requestNumber = 0;
  let pending = null;
  let currentRows = [];
  let selectedCategory = 'all';
  let visibleCount = pageSize;

  function element(tag, content, className) {
    const item = document.createElement(tag);
    item.textContent = content;
    if (className) item.className = className;
    return item;
  }

  function notice(text, failed = false) {
    field('notice').textContent = text;
    field('notice').classList.toggle('fail', failed);
  }

  function clearResult() {
    requestNumber++;
    pending?.abort();
    pending = null;
    field('run').disabled = !enabled;
    field('results').hidden = true;
    field('downloads').replaceChildren();
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  }

  function download(name, label, text) {
    const url = URL.createObjectURL(new Blob([text], {type: 'application/json;charset=utf-8'}));
    urls.push(url);
    const link = element('a', label);
    link.href = url;
    link.download = name;
    return link;
  }

  async function readReport(bundle, query) {
    if (typeof bundle?.reportText !== 'string' || typeof bundle.evidenceText !== 'string') {
      throw Error('本次查询缺少报告或对应证据。');
    }
    const report = JSON.parse(bundle.reportText);
    const source = JSON.parse(bundle.evidenceText);
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bundle.evidenceText));
    const digest = Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
    const c = report.coverage;
    if (report.sources?.length !== 1 || report.sources[0].sha256 !== digest || report.subject?.kind !== 'address' ||
        !Array.isArray(report.activities) || !c || !Number.isSafeInteger(c.fromHeight) ||
        !Number.isSafeInteger(c.throughHeight) || c.blocksRead !== c.throughHeight - c.fromHeight + 1) {
      throw Error('报告摘要或区块范围与证据不一致。');
    }
    if (source.network !== report.network || source.address !== report.subject.value ||
        !Array.isArray(source.blocks) || source.blocks.length !== c.blocksRead || !Array.isArray(source.matches) ||
        source.matches.length !== report.activities.length) throw Error('证据中的主体、网络或条数与报告不一致。');
    const manifests = new Map();
    let scannedMessages = 0;
    for (const [i, block] of source.blocks.entries()) {
      if (block.height !== c.fromHeight + i || block.network !== report.network || !Array.isArray(block.manifest) ||
          (i && block.parentHash !== source.blocks[i - 1].blockHash)) throw Error('证据中的区块序列不连续。');
      for (const tx of block.manifest) {
        if (manifests.has(tx.hash) || !Array.isArray(tx.messageTypes)) throw Error('交易清单缺失或重复。');
        manifests.set(tx.hash, {height: block.height, types: tx.messageTypes});
        scannedMessages += tx.messageTypes.length;
      }
    }
    if (manifests.size !== c.transactionsRead || scannedMessages !== c.messagesRead) throw Error('区块清单与报告总数不一致。');
    const excerpts = new Map(source.matches.map(match => [match.txHash + '/' + match.messageIndex, match]));
    if (query && (report.subject.value !== query.address || c.fromHeight !== query.fromHeight || c.throughHeight !== query.throughHeight)) {
      throw Error('返回的主体或区块范围与查询条件不一致。');
    }
    const transactions = new Set(), messages = new Set();
    for (const row of report.activities) {
      if (!categories.has(row.category) || !outcomes.has(row.outcome) || !Array.isArray(row.roles) ||
          !Array.isArray(row.amounts) || !Number.isSafeInteger(row.height) ||
          row.height < c.fromHeight || row.height > c.throughHeight || !/^[a-f0-9]{64}$/i.test(row.txHash) ||
          !Number.isSafeInteger(row.messageIndex) || row.messageIndex < 0) {
        throw Error('存在无法复核的行为记录。');
      }
      const tx = manifests.get(row.txHash);
      const record = excerpts.get(row.txHash + '/' + row.messageIndex);
      if (tx?.height !== row.height || tx.types[row.messageIndex] !== row.messageType ||
          record?.height !== row.height || record.messageType !== row.messageType) throw Error('行为记录无法对应到区块和回执。');
      transactions.add(row.txHash);
      messages.add(row.txHash + '/' + row.messageIndex);
    }
    if (transactions.size !== c.matchedTransactions || messages.size !== c.matchedMessages ||
        !Number.isSafeInteger(c.transactionsRead) || !Number.isSafeInteger(c.messagesRead) ||
        c.transactionsRead < c.matchedTransactions || c.messagesRead < c.matchedMessages) {
      throw Error('报告中的汇总数量与行为明细不一致。');
    }
    return {report, excerpts};
  }

  function activityRow(row) {
    const details = document.createElement('details');
    details.className = 'activity-row';
    const summary = document.createElement('summary');
    summary.append(element('span', row.action, 'entry-title'), element('span', outcomes.get(row.outcome), 'outcome'));
    details.append(summary, element('p', '地址角色 · ' + row.roles.join('、')));
    if (row.amounts.length) {
      const amounts = row.amounts.map(coin => BigInt(coin.amount).toLocaleString('en-US') + ' ' + coin.denom);
      details.append(element('p', '确认结算 · ' + amounts.join('、')));
    }
    details.append(element('p', '区块 ' + row.height.toLocaleString('en-US') + ' · 消息序号 ' + row.messageIndex, 'detail'));
    details.append(element('p', row.messageType, 'mono'));
    const tx = element('p', row.txHash, 'mono');
    if (field('range').dataset.network === 'me-chain') {
      const link = element('a', row.txHash);
      link.href = 'https://explorer.mec.me/en-US/transactions/' + encodeURIComponent(row.txHash) + '?netType=hub';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', '在主网浏览器查看交易 ' + row.txHash);
      tx.replaceChildren(link);
    }
    details.append(tx);
    const excerpt = element('details');
    excerpt.append(element('summary', '查看消息与回执摘录'));
    const raw = element('pre', JSON.stringify(row.excerpt, null, 2), 'mono');
    excerpt.append(raw);
    details.append(excerpt);
    return details;
  }

  function renderRecords() {
    const rows = currentRows.filter(row => selectedCategory === 'all' || row.category === selectedCategory);
    const visible = rows.slice(0, visibleCount);
    field('selection').textContent = rows.length ? '已显示 ' + visible.length + ' / ' + rows.length + ' 条行为' : '本次扫描及规则范围内没有命中。';
    field('records').replaceChildren(...visible.map(activityRow));
    if (visible.length < rows.length) {
      const more = element('button', '查看更多行为', 'secondary');
      more.type = 'button';
      more.addEventListener('click', () => { visibleCount += pageSize; renderRecords(); });
      field('records').append(more);
    }
    for (const button of field('categories').children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === selectedCategory));
    }
  }

  function render(bundle, {report, excerpts}, sample) {
    const c = report.coverage;
    currentRows = report.activities.map(row => ({...row, excerpt: excerpts.get(row.txHash + '/' + row.messageIndex)}));
    selectedCategory = 'all';
    visibleCount = pageSize;
    field('report-heading').textContent = sample ? '已采集的主网付款样本' : '本次地址行为';
    field('subject').textContent = report.subject.value;
    field('range').dataset.network = report.network;
    field('range').textContent = report.network + ' · 区块 ' + c.fromHeight.toLocaleString('en-US') + ' 至 ' + c.throughHeight.toLocaleString('en-US');
    field('tx-count').textContent = c.matchedTransactions;
    field('msg-count').textContent = c.matchedMessages;
    field('action-count').textContent = currentRows.length;
    field('coverage').textContent = '连续读取 ' + c.blocksRead + ' 个区块，共 ' + c.transactionsRead + ' 笔交易、' + c.messagesRead + ' 条顶层消息。上述命中数仅计该地址可识别的角色。';
    field('digest').textContent = report.sources[0].sha256;
    field('rule-version').textContent = report.ruleVersion;
    field('limits').replaceChildren(...report.limitations.map(text => element('li', text)));
    const buttons = [];
    for (const [key, label] of [['all', '全部'], ...categories]) {
      const count = currentRows.filter(row => key === 'all' || row.category === key).length;
      if (key === 'unclassified' && count === 0) continue;
      const button = element('button', label + ' · ' + count);
      button.type = 'button';
      button.dataset.category = key;
      button.addEventListener('click', () => { selectedCategory = key; visibleCount = pageSize; renderRecords(); });
      buttons.push(button);
    }
    field('categories').replaceChildren(...buttons);
    renderRecords();
    field('downloads').replaceChildren(download('report.json', '下载报告 JSON', bundle.reportText),
      download('activity.json', '下载采集证据 JSON', bundle.evidenceText));
    notice('已核对证据摘要、区块范围和命中计数。客户授权额度与任务履约须另行举证。');
    field('results').hidden = false;
  }

  async function showSample() {
    clearResult();
    const sequence = requestNumber;
    try {
      const bundle = window.activitySample;
      const result = await readReport(bundle);
      if (sequence !== requestNumber) return;
      field('address').value = result.report.subject.value;
      field('first').value = result.report.coverage.fromHeight;
      field('last').value = result.report.coverage.throughHeight;
      render(bundle, result, true);
    } catch (error) { if (sequence === requestNumber) notice(error.message, true); }
  }

  field('query').addEventListener('input', () => {
    clearResult();
    notice('查询条件已更改。');
  });
  field('query').addEventListener('submit', async event => {
    event.preventDefault();
    if (!enabled) return;
    clearResult();
    const sequence = requestNumber;
    const query = {address: field('address').value.trim(), fromHeight: Number(field('first').value), throughHeight: Number(field('last').value)};
    if (query.throughHeight < query.fromHeight || query.throughHeight - query.fromHeight >= maxBlocks) {
      notice('请选择 1 至 ' + maxBlocks + ' 个连续区块，截止区块须等于或晚于起始区块。', true);
      return;
    }
    field('run').disabled = true;
    pending = new AbortController();
    notice('正在核对区块与回执…');
    try {
      const response = await fetch('/api/activity', {method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify(query), signal:pending.signal, redirect:'error'});
      const bundle = await response.json();
      if (!response.ok) throw Error(bundle.error || '本次区块读取未完成。');
      const report = await readReport(bundle, query);
      if (sequence === requestNumber) render(bundle, report, false);
    } catch (error) {
      if (sequence === requestNumber) notice(error.message, true);
    } finally {
      if (sequence === requestNumber) { pending = null; field('run').disabled = !enabled; }
    }
  });
  async function connect() {
    let host;
    if (location.protocol !== 'file:') {
      try {
        const response = await fetch('/api/activity', {cache:'no-store',redirect:'error'});
        const config = await response.json();
        enabled = response.ok && config.enabled === true && typeof config.nodeHost === 'string' && Number.isSafeInteger(config.maxBlocks) && config.maxBlocks > 0;
        if (enabled) { maxBlocks = config.maxBlocks; host = config.nodeHost; }
      } catch { enabled = false; }
    }
    field('run').disabled = !enabled;
    field('service').textContent = enabled
      ? '每次最多 ' + maxBlocks + ' 个区块。提交后将通过 ' + host + ' 读取指定区块。'
      : '实时节点未启用。可离线查看已采集的主网付款样本。';
  }
  field('sample').addEventListener('click', showSample);
  void showSample();
  void connect();
})();
