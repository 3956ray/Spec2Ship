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
  const label = bundle.receipt.message.purpose === 'pilot' ? '试点' : '试阅';
  const en = html.startsWith('<!doctype html><html lang="en">');
  const panel = en ? `<details class="file-check" open><summary>Verify the PDF</summary>
    <p>Choose the PDF that came with this report. The signature check runs on this device.</p>
    <p>Contact the issuer separately to confirm their identity and check for updates or revocation.</p>
    <label>Select PDF <input id="verify-paired-pdf" type="file" accept=".pdf,application/pdf"></label>
    <p id="paired-result" role="status" aria-live="polite">No file selected</p></details>` : `<details class="file-check" open><summary>核对配套 PDF 原件</summary>
    <p>选择随附的 PDF 文件，在本机离线核对它与本网页是否配套、内容是否未被修改（${label}签名）。</p>
    <p>注意：离线核对仅确认这两份文件一致，无法查知报告签发后是否有更新或撤销；报告最新状态与签发方身份请通过独立渠道向签发机构确认。</p>
    <label>选择 PDF 原件 <input id="verify-paired-pdf" type="file" accept=".pdf,application/pdf"></label>
    <p id="paired-result" role="status" aria-live="polite">尚未选择文件</p></details>`;
  const payload = JSON.stringify(bundle).replaceAll('<', '\\u003c');
  const check = `(()=>{const bundle=${payload};
  const input=document.getElementById('verify-paired-pdf'),output=document.getElementById('paired-result');
  window.showPassport?.(bundle);
  let selection=0;
  input.addEventListener('change',async()=>{const generation=++selection;const file=input.files[0];
    if(!file){output.textContent='${en?'No file selected':'尚未选择文件'}';return}output.textContent='${en?'Checking signature…':'正在本机核对…'}';
    try{const pdf=new Uint8Array(await file.arrayBuffer());if(generation!==selection)return;
      PassportVerifier.verifyPortableReport(bundle.receipt,Uint8Array.from(atob(bundle.data),ch=>ch.charCodeAt(0)),pdf,bundle.issuer);
      output.textContent=${en}?'Verified. The PDF matches this report and its ${label==='试阅'?'demo':'pilot'} signature is valid.':'核对通过。这份 PDF 与本网页配套且内容相符（${label}签名有效）。离线无法确认后续是否有更新或撤销，请另行向签发方核实。';
    }catch{if(generation===selection)output.textContent=${en}?'Verification failed. Check that you selected the original PDF for this report.':'核对失败。所选文件或签名与本网页不符，请确认是否选错文件或已被修改。'}
  });})();`;
  return html.replace(slot, () => panel).replace('</body>', () =>
    script('/*! '+license.replaceAll('*/','* /')+' */\n'+ethers) + script(verifier) + script(check) + '</body>');
}
