// Start the local product server before running this read-only browser acceptance check.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4173/');
const suite = process.argv[3] || 'all';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use a loopback product server.');
assert.ok(['all','signatures','workspace'].includes(suite), 'Available suites: all, signatures, workspace');
const executor = 'me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7';
const observations = [];
const layoutFindings = new Set();
const screenshots = new Map();

async function fetchLocal(path, relativeTo = base) {
  const url = new URL(path, relativeTo);
  assert.equal(url.origin, base.origin);
  const response = await fetch(url, { redirect: 'error' });
  assert.equal(response.status, 200, url.pathname);
  return Buffer.from(await response.arrayBuffer());
}

async function verifyPublishedEvidence() {
  const release = new URL('resources/release/', base);
  const {reports} = JSON.parse(await fetchLocal('catalog.json', release));
  assert.ok(reports.some(report => report.id === 'mainnet-refund'));
  const evidenceDigests = new Map();
  for (const entry of reports) {
    const report = JSON.parse(await fetchLocal(entry.file, release));
    assert.equal(report.id, entry.id);
    assert.equal(report.kind, entry.kind);
    const references = new Set(report.sources.map(source => source.id));
    for (const claim of report.claims) {
      assert.ok(claim.evidence.length > 0, entry.id + ': evidence is missing');
      for (const ref of claim.evidence) assert.ok(references.has(ref), entry.id + ': ' + ref);
    }
    for (const source of report.sources.filter(source => !source.external)) {
      if (!evidenceDigests.has(source.url)) {
        const bytes = await fetchLocal(source.url, release);
        evidenceDigests.set(source.url, createHash('sha256').update(bytes).digest('hex'));
      }
      assert.equal(evidenceDigests.get(source.url), source.sha256, entry.id + ': ' + source.url);
    }
  }
  observations.push(reports.length + ' served reports and ' + evidenceDigests.size + ' distinct evidence digests checked');
}

async function open(page, path) {
  const response = await page.goto(new URL(path, base).href);
  assert.ok(response?.ok(), 'Could not open ' + path);
}

async function ensureFits(page) {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    overflow: Array.from(document.querySelectorAll('body *')).filter(element => (
      element.getBoundingClientRect().right > document.documentElement.clientWidth + 1
    )).map(element => element.id || element.className || element.tagName).slice(0, 8),
  }));
  if (dimensions.content > dimensions.width + 1) {
    const issue = 'Horizontal overflow on ' + page.url() + ': ' + JSON.stringify(dimensions);
    layoutFindings.add(issue);
    console.warn(issue);
  }
}

async function checkHeaderSpacing(page) {
  const spacing = await page.evaluate(() => {
    const title = document.querySelector('.brand-title');
    const firstTab = document.querySelector('.top-nav a');
    if (!title?.getClientRects().length || !firstTab?.getClientRects().length) return null;
    const text = document.createRange();
    text.selectNodeContents(title);
    const brand = text.getBoundingClientRect();
    text.selectNodeContents(firstTab);
    const tab = text.getBoundingClientRect();
    const sameRow = tab.top < brand.bottom && brand.top < tab.bottom;
    return sameRow ? tab.left - brand.right : null;
  });
  if (spacing !== null && spacing < 0) {
    layoutFindings.add('Brand overlaps the first navigation link by ' + -spacing + ' px');
  }
}

async function checkRapidSearch(page, nextQuery) {
  await open(page, 'customer.html?report=mainnet-refund');
  await page.getByRole('heading', {name:'合约退款核验'}).waitFor();
  const delayed = '**/resources/release/reports/mainnet-pay.json';
  const gate = Promise.withResolvers();
  await page.route(delayed, async route => {
    await gate.promise;
    await route.continue().catch(() => {}); // Cancellation of a superseded request is valid.
  });
  const input = page.getByRole('combobox');
  const submit = page.getByRole('button', {name:'查询', exact:true});
  try {
    await input.fill('mainnet-pay');
    await Promise.all([page.waitForRequest(delayed), submit.click()]);
    await input.fill(nextQuery);
    await submit.click();
    if (nextQuery === 'mainnet-meid') {
      await page.getByRole('heading', {name:'ME ID 登记地址及余额'}).waitFor();
    } else {
      await page.locator('#emptyState').waitFor({state:'visible'});
    }
    gate.resolve();
    await page.waitForLoadState('networkidle');
    assert.equal(new URL(page.url()).searchParams.get('report'), nextQuery);
    if (nextQuery === 'mainnet-meid') {
      assert.match(await page.locator('#reportTitle').innerText(), /ME ID 登记地址及余额/);
    } else {
      assert.equal(await page.locator('#reportTitle').isVisible(), false);
    }
  } finally {
    gate.resolve();
    await page.unroute(delayed);
  }
}

async function checkReviewWorkspace(page) {
  await open(page, '');
  await page.getByRole('heading', { name: '合约退款核验' }).waitFor();
  assert.match(await page.locator('#reportKindChip').innerText(), /链上地址/);
  assert.doesNotMatch(await page.locator('#reportKindChip').innerText(), /钱包/);
  assert.match(await page.locator('#claimsList').innerText(), /100,000,000 umec/);
  assert.match(await page.locator('#claimsList').innerText(), /待补证/);
  assert.equal(await page.locator('#relatedBar').isVisible(), false, 'The refund contract has no proven related wallets');
  await ensureFits(page);
  await checkHeaderSpacing(page);
  await page.getByRole('tab', {name: /来源/}).click();
  assert.doesNotMatch(await page.locator('#mainContent').innerText(), /\[object Object\]/);
  const original = page.locator('#sourcesList a[href*="evidence/refund.json"]').first();
  await original.waitFor();
  const archived = JSON.parse(await fetchLocal(await original.getAttribute('href')));
  assert.equal(archived.tx.height, 16476861);
  assert.equal(archived.tx.messageIndex, 0);

  const input = page.getByRole('combobox');
  await input.fill('2609049394781');
  await page.getByRole('button', {name:'查询', exact:true}).click();
  await page.getByRole('heading', {name:'ME ID 登记地址及余额'}).waitFor();
  const totals = await page.locator('#mainContent').innerText();
  assert.match(totals, /3,989,812 umec/);
  const related = await page.locator('#relatedBar a').evaluateAll(links => links.map(link =>
    new URL(link.href).searchParams.get('report')));
  assert.ok(related.includes('mainnet-bound-main'));
  assert.ok(related.includes('mainnet-bound-sub'));
  assert.ok(related.every(id => ['mainnet-bound-main','mainnet-bound-sub','mainnet-meid'].includes(id)));
  await page.locator('#relatedBar a[href*="mainnet-bound-sub"]').click();
  await page.getByRole('heading', {name:'登记子地址资产核验'}).waitFor();
  assert.match(await page.locator('#claimsList').innerText(), /0 umec/);
  await ensureFits(page);
  const exported = page.waitForEvent('download');
  await page.locator('#exportJsonBtn').click();
  const download = await exported;
  assert.equal(await download.failure(), null);
  const downloadedReport = await readFile(await download.path());
  const shippedReport = await fetchLocal('resources/release/reports/mainnet-bound-sub.json');
  assert.deepEqual(downloadedReport, shippedReport);

  await input.fill('unlisted-qa-example');
  await page.getByRole('button', {name:'查询', exact:true}).click();
  await page.locator('#emptyState').waitFor({state: 'visible'});
  assert.equal(await page.locator('#reportTitle').isVisible(), false);
  await ensureFits(page);
  await open(page, 'customer.html?report=demo-deviation');
  await page.getByRole('heading', {name:'模拟付款 · 授权内多付'}).waitFor();
  const claims = await page.locator('#claimsList').innerText();
  assert.match(claims, /授权范围内/);
  assert.match(claims, /多付 10,000 USDC/);
  assert.match(claims, /待评/);
  observations.push('Refund → original source, ME ID → child → export, unknown subject and synthetic overpayment');
}

async function checkPriorReports(page) {
  await open(page, 'lookup.html');
  await page.getByLabel('完整标识').fill(executor);
  await page.getByRole('button', { name: '查询' }).click();
  const result = page.locator('#result');
  await result.getByText(executor, { exact: true }).first().waitFor();
  assert.match(await result.innerText(), /客户原指令待补/);
  await result.getByRole('link', { name: /查看授权、到账与缺件/ }).waitFor();
  await ensureFits(page);
  await page.getByLabel('查询对象').selectOption('agent');
  await page.getByRole('button', { name: '查询' }).click();
  await result.getByText('未找到已核实的Agent报告', { exact: true }).waitFor();
  await page.getByLabel('完整标识').fill('unlisted-qa-example');
  await page.getByRole('button', { name: '查询' }).click();
  await result.getByText(/未收录|未找到|无匹配|未匹配|没有匹配/).first().waitFor();
  await ensureFits(page);

  await open(page, 'delegation-case.html');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: /下载本笔复核底稿/ }).click();
  const asset = await download;
  assert.equal(await asset.failure(), null);
  const original = await readFile(new URL('../web/resources/beta-hub-payment-review.md', import.meta.url));
  assert.deepEqual(await readFile(await asset.path()), original);
  observations.push('Beta executor, Agent attribution, unknown subject and byte-identical working paper');
}

async function checkSignedDelivery(page) {
  await open(page, 'verify.html?report=mainnet-refund');
  await page.getByText('签名与文件一致', {exact:true}).waitFor();
  const files = {};
  const names = {'report.json': '下载报告 JSON', 'report.pdf': '下载报告 PDF', 'receipt.json': '下载签名清单'};
  for (const [name, label] of Object.entries(names)) {
    const pending = page.waitForEvent('download');
    await page.getByRole('link', {name: label, exact:true}).click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), name);
    assert.equal(await download.failure(), null);
    files[name] = await readFile(await download.path());
  }
  assert.match(files['report.pdf'].toString('ascii', 0, 5), /^%PDF-/);
  assert.equal(JSON.parse(files['report.json']).id, 'mainnet-refund');
  assert.equal(JSON.parse(files['receipt.json']).message.reportId, 'mainnet-refund');
  const check = page.getByRole('button', {name:'核验所选文件'});
  for (const [id, name, mimeType] of [
    ['json-file', 'report.json', 'application/json'],
    ['pdf-file', 'report.pdf', 'application/pdf'],
  ]) {
    const fileInput = page.locator('#' + id);
    await fileInput.setInputFiles({name, mimeType, buffer: files[name]});
    await check.click();
    await page.getByText('签名与文件一致', {exact:true}).waitFor();
    await fileInput.setInputFiles({name, mimeType, buffer: Buffer.concat([files[name], Buffer.from('\n')])});
    await check.click();
    await page.getByText('核验未通过', {exact:true}).waitFor();
    assert.match(await page.locator('#state').innerText(), /不可据此使用/);
    await page.getByRole('button', {name:'恢复归档原件'}).click();
    await page.getByText('签名与文件一致', {exact:true}).waitFor();
  }
  await ensureFits(page);
  await open(page, 'verify.html?report=unknown-qa-record');
  await page.getByText('未找到签发记录', {exact:true}).waitFor();
  assert.ok(await check.isDisabled());
  observations.push('PDF, JSON and signature downloads; originals accepted, each one-byte change rejected; unknown ID');
}

async function checkOfflineSignature(page) {
  const viewer = new URL('../web/verify.html?report=mainnet-refund', import.meta.url);
  await page.goto(viewer.href);
  await page.getByText('签名与文件一致', {exact:true}).waitFor();
  assert.match(await page.locator('#state').innerText(), /当前状态待核验|本版已过期/);
  observations.push('Offline signature remains verifiable independently of current status');
}

async function captureDelivery(page, width) {
  const screens = [
    ['customer', 'customer.html?report=mainnet-refund', '#claimsList .claim-label'],
    ['verification', 'verify.html?report=mainnet-refund', '#auth'],
  ];
  for (const [name, url, ready] of screens) {
    await open(page, url);
    await page.locator(ready).first().waitFor();
    if (name === 'verification') await page.getByText('签名与文件一致', {exact:true}).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const image = await page.screenshot({fullPage:true, animations:'disabled'});
    screenshots.set(name + '-' + width + '.png', image);
  }
}

async function checkSubjectIntake(page) {
  await open(page, 'intake.html');
  await page.getByRole('heading', {name:'登记地址的原生银行余额'}).waitFor();
  assert.match(await page.locator('#metadata').innerText(), /2 \/ 2 个地址完整分页/);
  assert.equal(await page.locator('#accounts .data-row').count(), 2);
  assert.match(await page.locator('#message').innerText(), /主网采集样本/);
  const sample = {};
  for (const name of ['report.json', 'subject.json']) {
    const pending = page.waitForEvent('download');
    await page.getByRole('link', {name:'下载 ' + name, exact:true}).click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), name);
    sample[name] = await readFile(await download.path());
  }
  await page.getByRole('button', {name:'单地址 · 退款调用者'}).click();
  await page.getByRole('heading', {name:'该地址的原生银行余额'}).waitFor();
  assert.equal(await page.locator('#accounts .data-row').count(), 1);
  await page.getByText('导入本地采集文件', {exact:true}).click();
  const file = (name, buffer) => ({name, mimeType:'application/json', buffer});
  await page.locator('#report-file').setInputFiles(file('report.json', sample['report.json']));
  await page.locator('#evidence-file').setInputFiles(file('subject.json', sample['subject.json']));
  await page.getByRole('button', {name:'核对并查看'}).click();
  await page.getByRole('heading', {name:'登记地址的原生银行余额'}).waitFor();
  assert.match(await page.locator('#message').innerText(), /本地文件/);
  await page.locator('#evidence-file').setInputFiles(
    file('subject.json', Buffer.concat([sample['subject.json'], Buffer.from('\n')])));
  await page.getByRole('button', {name:'核对并查看'}).click();
  await page.locator('#message.fail').waitFor();
  assert.equal(await page.locator('#result').isVisible(), false);
  await ensureFits(page);
  observations.push('Archived subject lookup, two proven addresses, one-address view, file import and modified evidence rejected');
}

const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || 'chrome' });
try {
  await verifyPublishedEvidence();
  console.log(observations[0]);
  for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}]) {
    const page = await browser.newPage({viewport});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (suite !== 'workspace') {
      await checkSignedDelivery(page);
      await checkOfflineSignature(page);
      await checkPriorReports(page);
      await checkSubjectIntake(page);
      console.log('Signed delivery, offline verification and prior reports passed at width ' + viewport.width);
    }
    if (suite !== 'signatures') {
      await checkReviewWorkspace(page);
      await checkRapidSearch(page, 'mainnet-meid');
      await checkRapidSearch(page, 'unlisted-qa-example');
      observations.push('A slower previous result never overwrote the selected ME ID or an unmatched query');
    }
    assert.deepEqual(errors, [], 'Client runtime errors');
    if (process.env.CUSTOMER_SCREENSHOTS && suite === 'all') {
      await captureDelivery(page, viewport.width);
    }
    await page.close();
    observations.push('Checked viewport at ' + viewport.width + ' × ' + viewport.height);
  }
  console.log(observations.join('\n'));
  assert.deepEqual([...layoutFindings], [], 'Customer layout findings');
  if (screenshots.size) {
    await mkdir(process.env.CUSTOMER_SCREENSHOTS, {recursive:true});
    for (const [name, bytes] of screenshots) {
      await writeFile(join(process.env.CUSTOMER_SCREENSHOTS, name), bytes);
    }
  }
} finally {
  await browser.close();
}
