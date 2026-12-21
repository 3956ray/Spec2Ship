// Produce one offline reading copy and its archival PDF from the same frozen subject.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Wallet } from 'ethers';
import { buildClientModel } from './client-report/model.mjs';
import { renderInteractive } from './client-report/interactive.mjs';
import { renderPrint } from './client-report/print.mjs';
import { attachVerification } from './client-report/issue.mjs';

const run = promisify(execFile);
const browser = process.env.CHROME_BINARY || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'chromium');
const destination = process.argv[2];
if (!destination) throw Error('Usage: node scripts/build-client-pair.mjs <new-output-directory>');
const output = resolve(destination);
const scratch = await mkdtemp(join(tmpdir(), 'spec2ship-client-print-'));
const issuedOn = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'}).format(new Date());
const model = await buildClientModel(issuedOn);
const signer = Wallet.createRandom();
model.issuer = signer.address;

try {
  const printFile = join(scratch, 'report.html');
  const pdfFile = join(scratch, model.pdfName);
  await writeFile(printFile, renderPrint(model));
  await run(browser, ['--headless','--disable-gpu','--disable-background-networking','--no-first-run',
    '--no-pdf-header-footer','--user-data-dir=' + join(scratch, 'chrome-profile'),
    '--print-to-pdf=' + pdfFile, pathToFileURL(printFile).href], {timeout: 90000});
  const pdf = await readFile(pdfFile);
  const html = await attachVerification(renderInteractive(model), model, pdf, signer);
  // A fresh directory avoids mixing the two editions, or replacing an earlier signed copy.
  await mkdir(output);
  try {
    await writeFile(join(output, model.pdfName), pdf, {flag: 'wx'});
    await writeFile(join(output, '指定地址风险护照.html'), html, {flag: 'wx'});
  } catch (error) {
    await rm(output, {recursive:true, force:true});
    throw error;
  }
  console.log(model.reportId, model.edition, output, 'issuer', model.issuer);
} finally {
  await rm(scratch, {recursive:true, force:true});
}
