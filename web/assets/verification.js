'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const snapshot = window.PASSPORT_ISSUANCE;
  const reportId = new URLSearchParams(location.search).get('report') || 'mainnet-refund';
  const stateNames = {active:'有效', expired:'已过期', superseded:'已被取代', revoked:'已撤销', unverified:'待核验'};
  const bundle = snapshot && Object.hasOwn(snapshot.bundles, reportId) ? snapshot.bundles[reportId] : null;
  let runNumber = 0;

  function message(id, text, failed = false) {
    $(id).textContent = text;
    $(id).classList.toggle('fail', failed);
  }
  function timestamp(value) {
    return new Date(value * 1000).toLocaleString('zh-CN', {timeZone:'Asia/Shanghai',hour12:false})+'（北京时间）';
  }
  function field(label, value) {
    const term = document.createElement('dt'), detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = value;
    $('meta').append(term, detail);
  }
  function decode(value) {
    return Uint8Array.from(atob(value), c => c.charCodeAt(0));
  }
  async function readOriginal(path, type, embedded) {
    if (location.protocol === 'file:') return type === 'receipt' ? embedded : decode(embedded);
    const response = await fetch(path, {cache:'no-store',redirect:'error'});
    if (!response.ok) throw Error('读取归档原件失败');
    return type === 'receipt' ? response.json() : new Uint8Array(await response.arrayBuffer());
  }
  if (!bundle) {
    message('intro','当前交付包未收录此报告。');
    message('auth','未找到签发记录'); message('state','待核验');
    $('submit').disabled = true;
    return;
  }
  const base = 'resources/issued/'+snapshot.version+'/'+encodeURIComponent(reportId)+'/1/';
  $('back').href = 'customer.html?report='+encodeURIComponent(reportId);
  function clearVerifiedMetadata() {
    $('meta').replaceChildren();
    message('intro',reportId+' · 所选报告');
  }
  function showMetadata(m, report) {
    $('meta').replaceChildren();
    message('intro',reportId+' · 第 '+m.revision+' 版 · '+(m.network==='me-chain'?'ME Hub 主网归档':m.network));
    field('签发用途', m.purpose === 'local-demo' ? '本地试点演示签发' : '本地试点签发');
    field('已验证签发者',m.issuer); field('主体',m.subject);
    field('签发时间',timestamp(m.issuedAt)); field('到期时间',timestamp(m.expiresAt));
    field('证据截止',m.network+' · '+m.throughHeight.toLocaleString('en-US'));
    if (typeof report.scope === 'string') field('证据范围',report.scope);
    field('规则版本',m.ruleVersion);
  }
  for (const [label,file] of [['下载报告 PDF','report.pdf'],['下载报告 JSON','report.json'],['下载签名清单','receipt.json']]) {
    const link = document.createElement('a');
    if (location.protocol === 'file:') {
      // Chrome opens file: PDFs in its viewer. A document-scoped Blob preserves download behavior.
      const pdf = file === 'report.pdf';
      const bytes = file === 'receipt.json'
        ? JSON.stringify(bundle.receipt, null, 2) + '\n'
        : decode(pdf ? bundle.pdf : bundle.json);
      link.href = URL.createObjectURL(new Blob([bytes], {type: pdf ? 'application/pdf' : 'application/json'}));
    } else {
      link.href = base + file;
    }
    link.textContent = label;
    link.download = file;
    $('downloads').append(link);
  }
  async function verify() {
    const sequence = ++runNumber;
    clearVerifiedMetadata();
    message('auth','核验中'); message('auth-note','正在比对原始文件字节和签发者公钥。');
    message('state','核验中'); message('state-note','');
    try {
      const selectedJson = $('json-file').files[0], selectedPdf = $('pdf-file').files[0];
      const [receipt, report, pdf] = await Promise.all([
        readOriginal(base+'receipt.json','receipt',bundle.receipt),
        selectedJson ? selectedJson.arrayBuffer().then(b=>new Uint8Array(b)) : readOriginal(base+'report.json','json',bundle.json),
        selectedPdf ? selectedPdf.arrayBuffer().then(b=>new Uint8Array(b)) : readOriginal(base+'report.pdf','pdf',bundle.pdf)
      ]);
      if (sequence !== runNumber) return;
      if (receipt.message.reportId !== reportId || receipt.message.revision !== 1) throw Error('报告编号或版本不符');
      const m = receipt.message;
      // Verify the actual downloaded receipt against the independently shipped release record.
      const proof = window.PassportVerifier.verifyPortableReport(receipt, report, pdf, snapshot.issuer, [bundle.receipt]);
      if (proof.snapshotStatus === 'unverified') throw Error('报告与受信交付快照不一致');
      showMetadata(m, JSON.parse(new TextDecoder().decode(report)));
      message('auth','签名与文件一致'); message('auth-note',selectedJson || selectedPdf ?
        '已使用所选文件核实试点签名、JSON 和 PDF 的摘要。':'已核实归档中的试点签名、JSON 和 PDF 的摘要。');
      const expired = Math.floor(Date.now()/1000) >= m.expiresAt;
      message('state',expired ? '本版已过期' : '当前状态待核验',expired);
      message('state-note','快照最后签署于 '+timestamp(proof.lastRecordAt)+'。最新更正与撤销状态须查询受信登记簿。');
      if (location.protocol === 'file:') return;
      try {
        const response = await fetch('api/report-status?'+new URLSearchParams({id:reportId, revision:String(m.revision)}),{cache:'no-store',redirect:'error'});
        if (sequence !== runNumber) return;
        if (!response.ok) {
          message('state-note','本机登记簿未返回可用的报告状态。请向签发方核对。');
          return;
        }
        const current = await response.json();
        if (sequence !== runNumber) return;
        if (current.authority === 'unconfigured') return;
        const matching = current.authority === 'configured-local' && current.reportId === proof.reportId &&
          current.revision === proof.revision && current.issuer?.toLowerCase() === proof.issuer.toLowerCase() &&
          current.receiptDigest === proof.receiptDigest && Number.isSafeInteger(current.asOf) &&
          Object.hasOwn(stateNames,current.status) && current.status !== 'unverified' &&
          !(current.status === 'active' && (expired || current.asOf >= m.expiresAt));
        if (!matching) {
          message('state',expired ? '本版已过期' : '当前状态待核验',true);
          message('state-note','登记簿回复与已验证的签发者、范围、版本或有效期不一致。请向签发方复核。');
          return;
        }
        message('state','本机受信登记簿 · '+stateNames[current.status],current.status !== 'active');
        message('state-note','查询时间 '+timestamp(current.asOf)+'。适用范围为本机配置的签发登记簿。');
      } catch { /* Offline verification remains available when the status service is unreachable. */ }
    } catch {
      if (sequence !== runNumber) return;
      clearVerifiedMetadata();
      message('auth','核验未通过',true); message('auth-note','请检查原件是否完整，以及文件、签名清单和该报告版本是否对应。');
      message('state','不可据此使用',true); message('state-note','请向签发方重新取得对应版本。');
    }
  }
  $('check').addEventListener('submit', event => { event.preventDefault(); void verify(); });
  $('check').addEventListener('change', () => { ++runNumber; clearVerifiedMetadata(); message('auth','有新文件待核验'); message('auth-note','点击“核验所选文件”复核。'); message('state','待核验'); message('state-note',''); });
  $('check').addEventListener('reset', () => {
    $('json-file').value = '';
    $('pdf-file').value = '';
    void verify();
  });
  void verify();
})();
