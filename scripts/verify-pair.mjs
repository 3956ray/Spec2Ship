import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { verifyPortableReport } from '../src/issuance/portable.ts';

// The repository pins one public demonstration. Never derive trust from the supplied HTML.
export const sample = Object.freeze({
  issuer:'0x0c181bE251Ff3c3470763337c16b1e97FCb9Cf77',
  subject:'me1vzr3mwrkk5mmqc8m2vnchgsuy4ve4ykuyhtefz',
  network:'me-chain', id:'RP-ME-16477053-PAY', purpose:'local-demo',
  htmlSha256:'64b9e2f2dc9f9abdf7795723ed905396973d6db997151ec64706179ecce06537',
});

export function readPairBundle(html) {
  const matches = [...html.toString('utf8').matchAll(/<script>\(\(\)=>\{const bundle=(\{[^\n]+\});\n/g)];
  if (matches.length !== 1) throw Error('Expected exactly one signed bundle');
  return JSON.parse(matches[0][1]);
}

export function verifyPair(html, pdf, expected, now = Math.floor(Date.now()/1000)) {
  const htmlSha256 = createHash('sha256').update(html).digest('hex');
  if (htmlSha256 !== expected.htmlSha256) throw Error('HTML digest mismatch');
  const {data,receipt} = readPairBundle(html);
  const json = Buffer.from(data, 'base64');
  if (json.toString('base64') !== data) throw Error('Invalid embedded bytes');
  const proof = verifyPortableReport(receipt, json, pdf, expected.issuer);
  const m = receipt.message;
  if (m.subjectKind !== 'address' || m.subject !== expected.subject || m.reportId !== expected.id ||
      m.purpose !== expected.purpose || m.network !== expected.network) throw Error('Unexpected subject or scope');
  const time = now < m.issuedAt ? 'future' : now >= m.expiresAt ? 'expired' : 'within-window';
  return {reportId:m.reportId, revision:m.revision, network:m.network, subject:m.subject, issuer:m.issuer,
    purpose:m.purpose, htmlSha256, receiptDigest:proof.receiptDigest, signedFiles:'match', time,
    currentStatus:proof.status, decision:'manual-review'};
}

async function main() {
  const options = Object.fromEntries(['html','pdf',...Object.keys(sample)].map(k=>[k,{type:'string'}]));
  const {values} = parseArgs({options});
  const custom = Object.keys(values).length > 0;
  if (custom && Object.keys(options).some(k=>!values[k])) throw Error('Required: ' + Object.keys(options).map(k=>'--'+k).join(' '));
  const html = await readFile(values.html ?? 'web/client/指定地址风险护照.html');
  const pdf = await readFile(values.pdf ?? 'web/client/指定地址风险护照.pdf');
  console.log(JSON.stringify(verifyPair(html,pdf,custom ? values : sample),null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{console.error(error.message); process.exitCode=1;});
}
