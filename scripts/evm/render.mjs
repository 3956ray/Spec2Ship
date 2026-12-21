// Values interpolated here are locally generated addresses, hashes and integer heights.
export function renderResult(result, probe) {
  const [initial, latest] = result.anchors;
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spec2Ship · 委托转账报告</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f4ef;color:#18372d;font:16px/1.65 system-ui,sans-serif}main{max-width:900px;margin:48px auto;padding:0 24px 30px}header{border-top:4px solid #205b48;padding-top:22px}h1{font-size:clamp(32px,6vw,54px);letter-spacing:-.04em;line-height:1.18;margin:12px 0}h2{font-size:22px;margin:0 0 12px}p{margin:7px 0}small{color:#50685b}.panel{background:#fff;border:1px solid #d0d9d3;border-radius:13px;padding:22px;margin-top:18px}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px;background:#163f33;color:white}.facts small{color:#c5d9cd}.facts strong{display:block;font-size:23px}a{color:#086749;text-underline-offset:3px}code{font:13px/1.5 ui-monospace,monospace;overflow-wrap:anywhere}details{padding:10px 0}summary{cursor:pointer}.line{padding:10px 0;border-bottom:1px solid #dee6df}.links{display:flex;gap:18px;flex-wrap:wrap}
</style><main><header><small>Spec2Ship　/　Risk Passport　/　本地 EVM · 31337</small>
<h1>B 完成了一笔委托转账</h1><p>A 预存 1 个本地原生测试币，指定 B 执行、C 收款。B 执行后，C 的余额增加了 1 个币。</p></header>
<section class="panel facts"><div><small>执行与到账</small><strong>已匹配</strong></div><div><small>授权范围</small><strong>符合</strong></div><div><small>同类任务</small><strong>1 笔完成</strong></div><div><small>主体等级</small><strong>待评级</strong></div></section>
<section class="panel"><h2>同一笔行为，两种查询范围</h2><p>地址报告记录 B 的这次执行。ME ID 示例使用模拟绑定，把同一条执行证据计入一次。这里只观察了一笔任务，整体评级仍待完整接单清单。</p>
<div class="links"><a href="passport-v2.json">看 B 的地址报告</a><a href="me-id.json">看模拟 ME ID 报告</a><a href="receipts.json">查看委托与执行回执</a></div>
<details><summary>查看执行交易和参与地址</summary><p>A　<code>${result.issuer}</code><br>B　<code>${result.executor}</code><br>C　<code>${result.recipient}</code></p><p>执行区块 ${result.paymentBlock}<br><code>${result.receipt}</code></p></details></section>
<section class="panel"><h2>地址报告的两个链上版本</h2><p>链上登记每份 JSON 文件的 Keccak-256 摘要。两次登记均已从合约状态和事件读回核对。</p>
<div class="line"><a href="${initial.filename}">版本 1 · 执行前</a>　区块 ${initial.block}<br><code>${initial.digest}</code></div>
<div class="line"><a href="${latest.filename}">版本 2 · 执行后</a>　区块 ${latest.block}<br><code>${latest.digest}</code></div>
<p><a href="verification.json">查看合约地址、版本及登记交易</a></p></section>
${probe ? `<section class="panel"><h2>公开测试网核验</h2><p>Meta Earth · 链 ID 400 · 区块 ${probe.block}。公开节点在一次只读调用中执行了合约创建、摘要登记与读回。返回的摘要与上面版本 2 的文件逐字节一致。该调用未广播。</p><a href="meta-earth-probe.json">查看公开节点核验结果</a></section>` : ''}
<p><small>此页保存本次隔离 Anvil 链运行的结果。金额单位为本地原生测试币，身份关系为合成样本。公开 Meta Earth 测试网兼容性由单独的只读核验命令检查。</small></p></main></html>`;
}
