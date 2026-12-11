import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const archive = new URL('../../web/resources/release/', import.meta.url);
const sections = [
  { name: '资金收付', status: '已核实', description: '逐笔核对转出、转入地址和金额，并与成功交易中的转账事件匹配。' },
  { name: '身份与授权', status: '登记已核实' },
  { name: '质押与治理', status: '覆盖有限', description: '已支持规则在本窗内未识别该地址的此类动作。其他质押及治理消息仍有覆盖缺口。' },
  { name: '合约与协议操作', status: '覆盖有限', description: '已支持规则在本窗内未识别该地址的此类动作。合约内部调用、抵押和负债头寸尚未核定。' }
];

export async function buildClientModel(issuedOn) {
  const report = JSON.parse(await readFile(new URL('reports/mainnet-pay.json', archive), 'utf8'));
  const inputs = new Map();
  for (const source of report.sources) {
    const bytes = await readFile(new URL(source.url, archive));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256, source.id);
    inputs.set(source.id, JSON.parse(bytes));
  }
  const window = inputs.get('window-pay');
  const coverage = inputs.get('coverage');
  assert.equal(window.address, report.subject.value);
  assert.equal(window.fromHeight, coverage.first);
  assert.equal(window.throughHeight, report.throughHeight);
  assert.equal(coverage.last, report.throughHeight);
  const sorted = window.rows.toSorted((a, b) => a.height - b.height || a.hash.localeCompare(b.hash) || a.index - b.index);
  const rows = sorted.map((row, index) => {
    const {from_address: sender, to_address: recipient} = row.roles;
    assert.notEqual(sender === window.address, recipient === window.address);
    assert.equal(row.type, '/cosmos.bank.v1beta1.MsgSend');
    assert.equal(row.code, 0);
    assert.equal(row.amount.length, 1);
    const [{amount, denom}] = row.amount;
    assert.equal(denom, 'umec');
    assert.match(amount, /^\d+$/);
    assert.deepEqual(row.transfers, [{sender, recipient, amount: amount + denom}]);
    const outbound = sender === window.address;
    return {...row, category: '资金收付', ref: 'T' + String(index + 1).padStart(2, '0'), direction: outbound ? 'out' : 'in',
      counterparty: outbound ? recipient : sender, amount, denom};
  });
  const transactionCount = new Set(rows.map(row => row.hash)).size;
  assert.equal(transactionCount, window.distinctMatchedTx);
  assert.equal(transactionCount, rows.length, 'This edition expects one observed transfer per matched transaction');
  const outgoing = rows.filter(row => row.direction === 'out');
  const incoming = rows.filter(row => row.direction === 'in');
  const sum = group => group.reduce((value, row) => value + BigInt(row.amount), 0n).toString();
  const stats = {outCount: outgoing.length, inCount: incoming.length, outAmount: sum(outgoing),
    inAmount: sum(incoming), transactionCount, counterpartyCount: new Set(rows.map(row => row.counterparty)).size};
  const bindingBytes = await readFile(new URL('address-binding.json', import.meta.url));
  const binding = JSON.parse(bindingBytes);
  assert.equal(binding.length, 2);
  for (const item of binding) {
    assert.equal(item.height, report.throughHeight);
    assert.equal(item.info.address, report.subject.value);
    assert.equal(item.info.status, 'DID_STATUS_ACTIVE');
    assert.deepEqual(item.info, binding[0].info);
  }
  const identity = 'ME ID ' + binding[0].info.did + ' 的登记主地址。本次查询核实了地址绑定关系。';
  const categories = sections.map(section => ({...section,
    description: section.name === '身份与授权' ? identity : section.description,
    refs: rows.filter(row => row.category === section.name).map(row => row.ref)}));
  return { report, window, coverage, rows, stats, sections:categories, identity, binding,
    title: '链上行为报告', mandateReview: {status:'not_assessed', label:'委托执行情况未评估。'},
    reportId: 'RP-ME-16477053-PAY', edition: '1.4', issuedOn,
    bankLabel: {
      messageType: '/cosmos.bank.v1beta1.MsgSend', title: '轉賬',
      source: 'https://explorer.mec.me/static/js/index.DFyvBbGl.js',
      sha256: 'd392345914c1b76d28170238b7184f9602455f8469778163860ceb397893d716',
      note: 'Hub 字典基础名称。浏览器可按备注另行显示标题。'
    },
    subject: report.subject, network: report.network, throughHeight: report.throughHeight, ruleVersion: report.ruleVersion,
    evidence: [...report.sources.map(({id,label,sha256}) => ({id,label,sha256})),
      {id:'binding', label:'ME ID 双向登记查询摘录 · 高度 ' + report.throughHeight, sha256:createHash('sha256').update(bindingBytes).digest('hex')}], pdfName: '指定地址风险护照.pdf',
    decision: {
      title: `观察期内已核实 ${stats.transactionCount} 笔链上收付，其中转出 ${stats.outCount} 笔、转入 ${stats.inCount} 笔。`,
      detail: '逐笔核对了原生币转账的付款地址、实际入账地址和金额。'
    }
  };
}
