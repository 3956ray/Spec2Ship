import { readFile } from 'node:fs/promises';
import { keccak256, ZeroHash } from 'ethers';
import { sign } from '../../src/issuance/receipt.ts';
import { verifyPortableReport } from '../../src/issuance/portable.ts';

const assets = new URL('../../web/assets/', import.meta.url);
const script = value => '<script>' + value.replace(/<\/script/gi, '<\\/script') + '</script>';

export async function attachVerification(html, model, pdf, signer) {
  const bytes = Buffer.from(JSON.stringify(model));
  const issuedAt = Math.floor(Date.now() / 1000);
  const message = { subjectKind: model.subject.kind, subject: model.subject.value, network: model.network,
    throughHeight: model.throughHeight, ruleVersion: model.ruleVersion, reportId: model.reportId,
    revision: 1, action: 'issue', purpose: 'local-demo', issuer: signer.address, issuedAt,
    expiresAt: issuedAt + 30 * 86400, jsonDigest: keccak256(bytes), pdfDigest: keccak256(pdf),
    previous: ZeroHash, reason: '' };
  const receipt = await sign(message, signer);
  return attachSignedBundle(html, {receipt, issuer: signer.address, data: bytes.toString('base64')}, pdf);
}

export async function attachSignedBundle(html, bundle, pdf) {
  const slot = '<!--SIGNATURE_PANEL-->';
  if (html.split(slot).length !== 2) throw Error('Report must contain exactly one verification panel');
  verifyPortableReport(bundle.receipt, Buffer.from(bundle.data, 'base64'), pdf, bundle.issuer);
  const [ethers, verifier, license] = await Promise.all(['vendor/ethers-6.15.0.min.js','receipt-verifier.js','vendor/ethers-LICENSE.txt']
    .map(file => readFile(new URL(file, assets), 'utf8')));
  const panel = `<details class="file-check"><summary>核对配套 PDF 原件</summary>
    <p>选取收到的 PDF，在本机核对文件和内嵌报告数据的试阅签名。报告状态以签发方最新登记为准。</p>
    <p>试阅签发地址 <code>${bundle.issuer}</code>。签发方身份请通过独立渠道确认。</p>
    <label>选择 PDF 原件 <input id="verify-paired-pdf" type="file" accept=".pdf,application/pdf"></label>
    <p id="paired-result" role="status" aria-live="polite">尚未选择文件</p></details>`;
  const payload = JSON.stringify(bundle);
  const check = `(()=>{const bundle=${payload};
  const input=document.getElementById('verify-paired-pdf'),output=document.getElementById('paired-result');
  let selection=0;
  input.addEventListener('change',async()=>{const generation=++selection;const file=input.files[0];
    if(!file){output.textContent='尚未选择文件';return}output.textContent='正在本机核对…';
    try{const pdf=new Uint8Array(await file.arrayBuffer());if(generation!==selection)return;
      PassportVerifier.verifyPortableReport(bundle.receipt,Uint8Array.from(atob(bundle.data),ch=>ch.charCodeAt(0)),pdf,bundle.issuer);
      output.textContent='核对通过。PDF 和内嵌报告数据与本次试阅签名相符。最新撤销或更正状态待核。';
    }catch{if(generation===selection)output.textContent='核对失败。所选文件或签名与本期归档不符。'}
  });})();`;
  return html.replace(slot, () => panel).replace('</body>', () =>
    script('/*! '+license.replaceAll('*/','* /')+' */\n'+ethers) + script(verifier) + script(check) + '</body>');
}
