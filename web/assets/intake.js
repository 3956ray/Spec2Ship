'use strict';

(() => {
  const encoder = new TextEncoder();
  function demand(condition, message) { if (!condition) throw Error(message); }
  async function digest(text) {
    const result = await crypto.subtle.digest('SHA-256', encoder.encode(text));
    return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2, '0')).join('');
  }

  function checkBank(bank, height) {
    demand(Array.isArray(bank.pages) && bank.pages.length > 0, '缺少余额分页。');
    let expectedCursor = '';
    const cursors = new Set();
    const balances = new Map();
    for (const [index, page] of bank.pages.entries()) {
      const route = new URL(page.route, 'https://node.invalid');
      demand(route.pathname === '/cosmos/bank/v1beta1/balances/' + bank.address &&
        (route.searchParams.get('pagination.key') ?? '') === expectedCursor && page.requestedHeight === height, '余额来源或分页路径不一致。');
      demand(/^[a-f0-9]{64}$/.test(page.responseSha256), '缺少余额响应摘要。');
      if (page.http !== 200) {
        demand(Number.isInteger(page.http) && page.http >= 300 && page.http < 600 && bank.complete === false && index === bank.pages.length - 1, '失败分页被计入余额。');
        return null;
      }
      demand(page.servedHeight === String(height) && Array.isArray(page.coins), '返回高度或余额记录不一致。');
      for (const coin of page.coins) {
        demand(typeof coin.denom === 'string' && coin.denom && typeof coin.amount === 'string' && /^\d+$/.test(coin.amount) && !balances.has(coin.denom), '资产金额或分页重复。');
        balances.set(coin.denom, coin.amount);
      }
      demand(page.nextKey === null || typeof page.nextKey === 'string', '缺少分页结束标记。');
      expectedCursor = page.nextKey ?? '';
      demand(Boolean(expectedCursor) === (index < bank.pages.length - 1) && !cursors.has(expectedCursor), '余额分页未读全或游标重复。');
      cursors.add(expectedCursor);
    }
    demand(bank.complete === true && bank.balances && Object.keys(bank.balances).length === balances.size &&
      [...balances].every(([key, amount]) => bank.balances[key] === amount), '分页明细与地址余额汇总不一致。');
    return BigInt(balances.get('umec') ?? '0');
  }

  async function validate({ reportText, evidenceText }) {
    const report = JSON.parse(reportText), evidence = JSON.parse(evidenceText);
    demand(report?.schemaVersion === 1 && report.ruleVersion === 'me-hub-bank/1.0', '请选择新主体采集器输出的报告和证据。');
    demand(report.sources?.length === 1 && report.sources[0].id === 'subject' && report.sources[0].sha256 === await digest(evidenceText), '证据文件的 SHA-256 与报告不匹配。');
    const { subject, throughHeight, network } = report;
    const source = new URL(evidence.sourceOrigin);
    demand(['https:', 'http:'].includes(source.protocol) && source.origin === evidence.sourceOrigin, '采集节点来源无效。');
    demand(typeof subject?.value === 'string' && ['address', 'me-id'].includes(subject.kind), '主体格式无效。');
    demand(['me-chain','mechain_400-1'].includes(network) && network === evidence.network && network === report.chainId &&
      Number.isSafeInteger(throughHeight) && throughHeight > 0 && throughHeight === evidence.anchor.height &&
      evidence.anchor.route === '/cosmos/base/tendermint/v1beta1/blocks/' + throughHeight &&
      /^[a-f0-9]{64}$/.test(evidence.anchor.responseSha256) && evidence.anchor.http === 200 &&
      evidence.anchor.time === report.cutoffTime && Number.isFinite(Date.parse(evidence.anchor.time)) && evidence.anchor.blockHash, '报告与证据的网络或截止区块不一致。');
    const family = 'scope-' + (await digest([network, subject.kind, subject.value].join('/'))).slice(0,24);
    demand(family === report.id, '报告编号与主体不一致。');
    const binding = evidence.binding;
    const accounts = subject.kind === 'me-id' ? [binding?.main, binding?.sub].filter(Boolean) : [subject.value];
    if (subject.kind === 'me-id') demand(binding?.did === subject.value && binding?.main && binding.http === 200 && binding.status === 'DID_STATUS_ACTIVE' &&
      binding.route === '/metaearth/did/didInfo?did=' + subject.value && /^[a-f0-9]{64}$/.test(binding.responseSha256) &&
      binding.requestedHeight === throughHeight && binding.servedHeight === String(throughHeight), '指定区块的登记信息不一致。');
    demand(accounts.length > 0 && accounts.length === new Set(accounts).size && Array.isArray(evidence.bank) &&
      accounts.length === evidence.bank.length && accounts.every((address,i) => address === evidence.bank[i].address), '报告主体和余额地址清单不一致。');
    const amounts = evidence.bank.map(record => checkBank(record, throughHeight));
    const complete = amounts.every(amount => amount !== null);
    const balance = complete ? amounts.reduce((sum,value) => sum + value, 0n).toLocaleString('en-US') + ' umec' : '金额待核';
    const asserted = report.claims.filter(claim => claim.label === '原生银行余额');
    demand(asserted.length === 1 && asserted[0].outcome === balance && asserted[0].status === (complete ? 'verified' : 'missing'), '报告金额或证据状态与分页复算不一致。');
    return { subject, network, throughHeight, time: evidence.anchor.time, origin: evidence.sourceOrigin, accounts, amounts, complete, balance };
  }

  // Shared with service-independent browser verification tests.
  globalThis.Spec2ShipSubjectIntake = { validate };
  if (typeof document === 'undefined') return;

  const at = id => document.getElementById(id);
  const downloads = [];
  let generation = 0;
  let online = false;
  function setMessage(message, failed = false) {
    at('message').textContent = message;
    at('message').classList.toggle('fail', failed);
  }
  function reset() {
    at('result').hidden = true;
    at('downloads').replaceChildren();
    while (downloads.length) URL.revokeObjectURL(downloads.pop());
    for (const id of ['sample-id','sample-address']) at(id).setAttribute('aria-pressed','false');
  }
  function linkDownload(filename, content) {
    const url = URL.createObjectURL(new Blob([content], {type:'application/json'}));
    downloads.push(url);
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.textContent = '下载 ' + filename;
    return link;
  }
  async function show(load, mode) {
    const token = ++generation;
    reset(); setMessage('正在核对报告与证据…');
    try {
      const files = await load();
      const d = await validate(files);
      if (generation !== token) return;
      const fields = [['主体',d.subject.value],['网络与高度',d.network + ' · ' + d.throughHeight.toLocaleString('en-US')],
        ['区块时间',d.time],['采集节点',d.origin],['证据范围',d.amounts.filter(n => n !== null).length + ' / ' + d.accounts.length + ' 个地址完整分页']];
      const terms = fields.flatMap(([label,value]) => {
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = label; dd.textContent = value; return [dt,dd];
      });
      at('metadata').replaceChildren(...terms);
      at('accounts').replaceChildren(...d.accounts.map((address,index) => {
        const row = document.createElement('p');
        row.className = 'data-row';
        row.style.overflowWrap = 'anywhere';
        row.textContent = address + ' · ' + (d.amounts[index] === null ? '读取未完成' : d.amounts[index].toLocaleString('en-US') + ' umec');
        return row;
      }));
      at('result-title').textContent = d.subject.kind === 'me-id' ? '登记地址的原生银行余额' : '该地址的原生银行余额';
      at('balance').textContent = d.balance;
      at('result-detail').textContent = d.complete ? '已按指定高度复算所有登记在本次报告范围内的银行分页。' : '部分地址未取得完整数据，汇总金额待核。';
      at('downloads').replaceChildren(linkDownload('report.json',files.reportText),linkDownload('subject.json',files.evidenceText));
      at('result').hidden = false;
      if (mode === 'identity' || mode === 'address') at(mode === 'identity' ? 'sample-id' : 'sample-address').setAttribute('aria-pressed','true');
      setMessage('证据摘要、主体范围及分页金额已核对 · ' + ({identity:'主网采集样本',address:'主网采集样本',local:'本地文件',live:'本轮节点查询'})[mode] + ' · 签发状态须另验');
    } catch (error) {
      if (generation === token) setMessage(error instanceof SyntaxError ? '文件无法解析，请选择成对的 JSON。' : error.message, true);
    }
  }

  const sample = id => show(() => window.intakeSamples[id], id);
  at('sample-id').addEventListener('click', () => sample('identity'));
  at('sample-address').addEventListener('click', () => sample('address'));
  at('intake-import').addEventListener('submit', event => {
    event.preventDefault();
    show(async () => {
      const report = at('report-file').files[0], evidence = at('evidence-file').files[0];
      demand(report && evidence && report.size <= 2_000_000 && evidence.size <= 12_000_000, '请选择报告及证据文件（最多 2 MB 和 12 MB）。');
      const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
      return {reportText: decoder.decode(await report.arrayBuffer()), evidenceText: decoder.decode(await evidence.arrayBuffer())};
    }, 'local');
  });
  at('kind').addEventListener('change', () => {
    at('subject').value = '';
    at('subject').placeholder = at('kind').value === 'address' ? 'me1…' : 'ME ID 数字编号';
  });
  at('collect').addEventListener('submit', async event => {
    event.preventDefault();
    if (!online || at('run').disabled) return;
    at('run').disabled = true;
    await show(async () => {
      const query = { [at('kind').value]: at('subject').value.trim(), height: Number(at('height').value) };
      const response = await fetch('/api/subject',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(query)});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || '节点查询失败。');
      return result;
    }, 'live');
    at('run').disabled = !online;
  });
  async function connect() {
    let host;
    try {
      if (location.protocol === 'file:') throw Error();
      const response = await fetch('/api/subject',{cache:'no-store'});
      const config = await response.json();
      host = config.nodeHost;
      online = response.ok && config.enabled === true && typeof host === 'string' && host.length > 0;
    } catch { online = false; }
    at('run').disabled = !online;
    at('node-state').textContent = online ? '提交后，所填地址或 ME ID 与高度会发送至 ' + host + '。' : '实时采集未启用。可查看现场样本、导入采集文件，或配置 SPEC2SHIP_ME_NODE 后启动本地服务。';
  }
  sample('identity');
  connect();
})();
