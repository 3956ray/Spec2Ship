import { strict as assert } from 'node:assert';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { verifyPortableReport } from '../src/issuance/portable.ts';
import type { Receipt } from '../src/issuance/receipt.ts';

test('customer pair is a single subject, with matching signed data and PDF bytes', async () => {
  const folder = new URL('../web/client/', import.meta.url);
  const htmlName = '指定地址风险护照.html';
  const pdfName = '指定地址风险护照.pdf';
  assert.deepEqual((await readdir(folder)).sort(), [htmlName, pdfName]);
  const [html, pdf] = await Promise.all([readFile(new URL(htmlName, folder), 'utf8'), readFile(new URL(pdfName, folder))]);
  const embedded = /<script>\(\(\)=>\{const bundle=(\{[^\n]+\});\n/.exec(html)?.[1];
  assert.ok(embedded, 'Expected a self-contained signed report');
  const bundle: {data: string, issuer: string, receipt: Receipt} = JSON.parse(embedded);
  const bytes = Buffer.from(bundle.data, 'base64');
  const result = verifyPortableReport(bundle.receipt, bytes, pdf, bundle.issuer);
  assert.equal(result.reportId, 'RP-ME-16477053-PAY');
  assert.throws(() => verifyPortableReport(bundle.receipt, bytes, Buffer.concat([pdf, Buffer.from([10])]), bundle.issuer));
  const model = JSON.parse(bytes.toString('utf8'));
  const visibleReport = html.slice(0, html.indexOf('</main>'));
  assert.ok(visibleReport.includes(result.reportId));
  assert.ok(visibleReport.includes(model.subject.value));
  assert.ok(visibleReport.includes(model.decision.title));
  for (const section of model.sections) assert.ok(visibleReport.includes(section.name));
  const cards = [...visibleReport.matchAll(/<details class="record".*?<\/a><\/div>\s*<\/details>/gs)].map(match => match[0]);
  assert.equal(cards.length, model.rows.length);
  for (const [index, row] of model.rows.entries()) {
    const card = cards[index];
    assert.ok(card);
    assert.ok(card.includes(`${model.report.chainId}/${row.hash}/${row.index}`));
    assert.ok(card.includes(`实际付款地址</dt><dd class="mono">${row.transfers[0].sender}`));
    assert.ok(card.includes(`实际收款地址</dt><dd class="mono">${row.transfers[0].recipient}`));
    assert.ok(card.includes('字典基础标签「轉賬」'));
    assert.equal(row.type, model.bankLabel.messageType);
  }
  assert.equal(model.rows.length, 20);
  assert.ok(!visibleReport.includes('合约退款核验'));
});

test('public report leads with verified activity and preserves the identity snapshot', async () => {
  const html = await readFile(new URL('../web/client/指定地址风险护照.html', import.meta.url), 'utf8');
  const visible = html.slice(0, html.indexOf('</main>'));
  assert.match(visible, /<h1[^>]*>链上行为报告<\/h1>/);
  assert.ok(visible.includes('观察期内已核实 20 笔链上收付，其中转出 11 笔、转入 9 笔。'));
  assert.ok(visible.includes('委托执行情况未评估。'));
  assert.doesNotMatch(visible, /待评级|判断与补件|待补材料|mandate-performance/);
  assert.ok(visible.includes('ME ID 双向登记查询摘录'));
  assert.ok(visible.includes('登记归属是截止高度的状态'));
});
