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
  let sampleScore;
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
    field('cancel').hidden = true;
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

  function checkBatch(row, record, address) {
    if (row.messageType !== '/cosmos.bank.v1beta1.MsgMultiSend') {
      if (row.outputs !== undefined) throw Error('非批量消息包含额外输出。');
      return;
    }
    const isSender = record.inputs.length === 1 && record.inputs[0].address === address;
    const relevant = record.outputs.map((output, outputIndex) => ({...output, outputIndex}))
      .filter(output => isSender || output.address === address);
    if (JSON.stringify(row.outputs) !== JSON.stringify(relevant)) {
      throw Error('批量收付的地址、金额或输出序号与证据不符。');
    }
    const totals = new Map();
    if (row.outcome === 'confirmed') {
      if (record.code !== 0 || record.inputs.length !== 1 || !relevant.length) throw Error('批量收付缺少确认依据。');
      for (const output of relevant) {
        for (const {denom, amount} of output.coins) {
          totals.set(denom, (totals.get(denom) ?? 0n) + BigInt(amount));
        }
      }
    }
    const expected = Array.from(totals, ([denom, n]) => ({denom, amount:String(n)}));
    if (JSON.stringify(row.amounts) !== JSON.stringify(expected)) throw Error('批量收付的合计与证据不符。');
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
    const indexed = c?.mode === 'index';
    if (c?.mode && JSON.stringify(source.coverage) !== JSON.stringify(c)) throw Error('采集范围与证据不一致。');
    if (indexed && (source.discovery?.snapshot?.height !== c.throughHeight ||
        source.discovery.snapshot.network !== report.network || c.fromHeight !== 1 ||
        !source.discovery.indexes?.length)) throw Error('历史快照与报告不一致。');
    if (report.sources?.length !== 1 || report.sources[0].sha256 !== digest || report.subject?.kind !== 'address' ||
        !Array.isArray(report.activities) || !c || !Number.isSafeInteger(c.fromHeight) ||
        !Number.isSafeInteger(c.throughHeight) || (!indexed && c.blocksRead !== c.throughHeight - c.fromHeight + 1)) {
      throw Error('报告摘要或区块范围与证据不一致。');
    }
    if (source.network !== report.network || source.address !== report.subject.value ||
        !Array.isArray(source.blocks) || source.blocks.length !== c.blocksRead || !Array.isArray(source.matches) ||
        source.matches.length !== report.activities.length) throw Error('证据中的主体、网络或条数与报告不一致。');
    const manifests = new Map();
    let scannedMessages = 0;
    for (const [i, block] of source.blocks.entries()) {
      const previous = source.blocks[i - 1];
      const date = new Date(block.time).toISOString().slice(0,10);
      if ((!indexed && block.height !== c.fromHeight + i) || block.network !== report.network ||
          !Number.isSafeInteger(block.height) || block.height < c.fromHeight || block.height > c.throughHeight ||
          (c.fromDate && date < c.fromDate) || (c.throughDate && date > c.throughDate) ||
          !Array.isArray(block.manifest) || (previous && previous.height >= block.height) ||
          (previous && previous.height + 1 === block.height && block.parentHash !== previous.blockHash)) {
        throw Error('证据中的区块序列与报告不符。');
      }
      for (const tx of block.manifest) {
        if (manifests.has(tx.hash) || !Array.isArray(tx.messageTypes)) throw Error('交易清单缺失或重复。');
        manifests.set(tx.hash, {height: block.height, types: tx.messageTypes});
        scannedMessages += tx.messageTypes.length;
      }
    }
    if (manifests.size !== c.transactionsRead || scannedMessages !== c.messagesRead) throw Error('区块清单与报告总数不一致。');
    const excerpts = new Map(source.matches.map(match => [match.txHash + '/' + match.messageIndex, match]));
    if (query && (report.subject.value !== query.address || indexed !== (query.fromHeight === undefined) ||
        (!indexed && (c.fromHeight !== query.fromHeight || c.throughHeight !== query.throughHeight)) ||
        query.fromDate !== c.fromDate || query.throughDate !== c.throughDate)) {
      throw Error('返回的主体或区块范围与查询条件不一致。');
    }
    const transactions = new Set(), messages = new Set();
    let confirmedOutputs = 0;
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
      checkBatch(row, record, source.address);
      if (row.category === 'funds' && row.outcome === 'confirmed') confirmedOutputs += row.outputs?.length ?? 1;
      transactions.add(row.txHash);
      messages.add(row.txHash + '/' + row.messageIndex);
    }
    if ((c.mode && confirmedOutputs !== c.confirmedOutputs) ||
        messages.size !== report.activities.length || excerpts.size !== messages.size || transactions.size !== c.matchedTransactions || messages.size !== c.matchedMessages ||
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
    if (row.outputs?.length) {
      const list = element('details');
      list.append(element('summary', '相关输出 ' + row.outputs.length + ' 项 · ' +
        (row.outcome === 'confirmed' ? '已与回执核对' : '仅显示消息内容，未确认到账')));
      const panel = element('div', '', 'batch');
      for (const output of row.outputs) {
        panel.append(element('p', '#' + output.outputIndex + '　' + output.address + '　' +
          output.coins.map(c => c.amount + ' ' + c.denom).join(' + '), 'mono'));
      }
      list.append(panel);
      details.append(list);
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
    const term = field('filter').value.trim().toLowerCase();
    const rows = currentRows.filter(row => (selectedCategory === 'all' || row.category === selectedCategory) &&
      (!term || [row.txHash,row.action,row.messageType,field('subject').textContent,row.excerpt.message?.to_address,
        row.excerpt.message?.from_address,row.excerpt.sender,row.excerpt.contract,...(row.excerpt.inputs ?? []).map(i=>i.address),
        ...(row.outputs ?? []).map(o=>o.address)].some(x => x?.toLowerCase().includes(term))));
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
    field('filter').value = '';
    visibleCount = pageSize;
    field('report-heading').textContent = sample ? '已采集的主网付款样本' : '本次地址行为';
    field('subject').textContent = report.subject.value;
    field('range').dataset.network = report.network;
    field('range').textContent = report.network + ' · 区块 ' + c.fromHeight.toLocaleString('en-US') + ' 至 ' + c.throughHeight.toLocaleString('en-US');
    if (c.mode === 'index') {
      const dates = c.fromDate || c.throughDate ? (c.fromDate || '链起点') + ' 至 ' + (c.throughDate || '本次快照') + '（UTC）' : '全部历史索引';
      field('range').textContent = report.network + ' · ' + dates + ' · 快照区块 ' + c.throughHeight.toLocaleString('en-US') + ' · ' + report.cutoffTime;
    }
    const score=sample?sampleScore:bundle.score;
    const visible=score?.evidenceSha256===report.sources[0].sha256;
    field('execution-score').hidden=!visible;
    if(visible){
      field('score-value').textContent='地址执行分　'+(score.points??'—')+' / 100　·　'+score.label;
      field('score-text').textContent=['主动交易按哈希去重', '成功 '+score.successes+' / '+score.total+' 笔',
        '待核 '+score.pending+' 笔',...score.flags,'仅供观察执行结果'].join(' · ');
    }
    const confirmed = currentRows.filter(x => x.outcome === 'confirmed').length;
    const failed = currentRows.filter(x => x.outcome === 'failed').length;
    const unknown = currentRows.length - confirmed - failed;
    field('quality').textContent = (c.partial ? '部分结果 · ' : '') + '已核实 ' + confirmed + ' 条 · 失败 ' + failed +
      ' 条 · 待核 ' + unknown + ' 条' + (c.confirmedOutputs == null ? '' : ' · 已核实收付输出 ' + c.confirmedOutputs + ' 项');
    field('tx-count').textContent = c.matchedTransactions;
    field('msg-count').textContent = c.matchedMessages;
    field('action-count').textContent = currentRows.length;
    field('coverage').textContent = (c.mode === 'index' ? '实际核对索引命中的 ' : '连续读取 ') + c.blocksRead + ' 个区块，共 ' + c.transactionsRead + ' 笔交易、' + c.messagesRead + ' 条顶层消息。上述命中数仅计该地址可识别的角色。';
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
    if(bundle.previewToken) {
      const button=element('button','生成试阅 HTML 与 PDF');
      button.type='button';
      const target=element('div','','actions');
      const seq=requestNumber;
      button.onclick=async()=>{
        button.disabled=true;
        button.textContent='正在核对并生成…';
        try {
          const response=await fetch('/api/preview',{method:'POST',headers:{'content-type':'application/json'},
            body:JSON.stringify({token:bundle.previewToken}),redirect:'error'});
          const pair=await response.json();
          if(seq!==requestNumber)return;
          if(!response.ok)throw Error(pair.error);
          const links=['html','pdf'].map(ext=>{
            const bytes=Uint8Array.from(atob(pair[ext]),c=>c.charCodeAt(0));
            const url=URL.createObjectURL(new Blob([bytes],{type:ext==='pdf'?'application/pdf':'text/html'}));
            urls.push(url);
            const link=element('a','下载 '+ext.toUpperCase());
            link.href=url;link.download='指定地址风险护照.'+ext;return link;
          });
          target.replaceChildren(...links,download('trust.json','内部核验清单',JSON.stringify(pair.trust,null,2)));
          button.remove();
        }catch(e){button.disabled=false;button.textContent='重新生成试阅件';target.textContent=e.message}
      };
      field('downloads').append(button,element('p','本机试阅 · 临时签名。请将 HTML 与 PDF 原名存入同一文件夹。内部核验清单须另行保管。','rule'),target);
    }
    notice(c.partial ? '部分结果 · ' + report.limitations[0] : '已核对证据摘要、区块范围和命中计数。仅反映可核实的链上行为。', c.partial);
    field('results').hidden = false;
  }

  async function showSample() {
    clearResult();
    const sequence = requestNumber;
    try {
      const bundle = window.activitySample;
      const result = await readReport(bundle);
      if (sequence !== requestNumber) return;
      if (!field('address').value) field('address').value = result.report.subject.value;
      render(bundle, result, true);
    } catch (error) { if (sequence === requestNumber) notice(error.message, true); }
  }

  function changeScope() {
    for (const id of ['first','last','from-date','through-date']) {
      const input = field(id);
      input.disabled = field('mode').value !== (id.endsWith('date') ? 'dates' : 'blocks');
      input.parentElement.hidden = input.disabled;
    }
  }
  field('filter').addEventListener('input', () => { visibleCount=pageSize; renderRecords(); });
  field('cancel').addEventListener('click', () => { clearResult(); notice('已取消本次查询。'); });
  field('query').addEventListener('input', () => {
    changeScope();
    clearResult();
    notice('查询条件已更改。');
  });
  field('query').addEventListener('submit', async event => {
    event.preventDefault();
    if (!enabled) return;
    clearResult();
    const sequence = requestNumber;
    const query = {address: field('address').value.trim()};
    const mode = field('mode').value;
    if (mode === 'blocks') {
      query.fromHeight = Number(field('first').value);
      query.throughHeight = Number(field('last').value);
      if (query.throughHeight < query.fromHeight || query.throughHeight - query.fromHeight >= maxBlocks) {
        notice('逐块复查须选择 1 至 ' + maxBlocks + ' 个连续区块。', true);
        return;
      }
    } else if (mode === 'dates') {
      if (field('from-date').value) query.fromDate = field('from-date').value;
      if (field('through-date').value) query.throughDate = field('through-date').value;
      if ((!query.fromDate && !query.throughDate) || (query.fromDate && query.throughDate && query.fromDate > query.throughDate)) {
        notice('请至少填写一个日期，起始日期不得晚于截止日期。', true);
        return;
      }
    }
    field('cancel').hidden = false;
    field('run').disabled = true;
    pending = new AbortController();
    notice(mode === 'blocks' ? '正在逐块核对交易与回执…' : '正在检索历史索引并核对区块与回执，地址活跃时可能需要几分钟…');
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
      if (sequence === requestNumber) { pending = null; field('cancel').hidden = true; field('run').disabled = !enabled; }
    }
  });
  async function connect() {
    let host;
    if (location.protocol !== 'file:') {
      try {
        const response = await fetch('/api/activity', {cache:'no-store',redirect:'error'});
        const config = await response.json();
        sampleScore=config.sampleScore;
        enabled = response.ok && config.history === true && config.enabled === true && typeof config.nodeHost === 'string' && Number.isSafeInteger(config.maxBlocks) && config.maxBlocks > 0;
        if (enabled) { maxBlocks = config.maxBlocks; host = config.nodeHost; }
      } catch { enabled = false; }
    }
    field('run').disabled = !enabled;
    field('service').textContent = enabled
      ? '查询将向 ' + host + ' 提交该地址，仅读取公开记录。'
      : '实时节点未启用。可离线查看已采集的主网付款样本。';
  }
  field('sample').addEventListener('click', showSample);
  if (/^#me1[a-z0-9]+$/.test(location.hash)) field('address').value = location.hash.slice(1);
  changeScope();
  if(location.protocol!=='file:'){
    fetch(field('example').href,{method:'HEAD',redirect:'error'}).then(res=>{
      if(res.ok&&res.headers.get('content-type')?.startsWith('text/html'))field('example').hidden=false;
    }).catch(()=>{});
  }
  void connect();
})();
