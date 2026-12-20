const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const flagText={
  '覆盖有缺口':'部分历史未能读取',
  '主动交易待核':'含待核主动交易',
  '有未定角色':'含未定角色记录'
};

export function scoreView(scoring, print, ctx={}){
  if(!scoring)return {card:'',detail:''};
  const {address:s,policy:p}=scoring;
  const value=s.points===null?'—':s.points;
  const flags=s.flags.map(f=>flagText[f]||f).join(' · ');
  const pending=s.transactions.pending.length;
  const countLine=s.total||pending
    ? `主动成功 ${s.successes} 笔 · 失败 ${s.failures} 笔${pending?' · 待核 '+pending+' 笔':''}`
    : '未查到可计分的主动交易';
  const card=`<div class="execution" data-state="${esc(s.status)}">
    <div><small>地址执行分</small><div class="points">${value} <small>/ 100</small></div></div>
    <div><b>${esc(s.label)}</b><div class="exec-counts">${countLine}</div>
    ${flags?'<div class="exec-flags">'+esc(flags)+'</div>':''}</div>
    <div class="exec-foot"><span>仅反映已确认主动操作，不代表信用或履约能力</span>${print?'':'<button id="why-score" type="button">查看评分说明 ↗</button>'}</div>
    </div>`;

  const parts=[];
  if(s.total){
    parts.push(`成功 ${s.successes} 笔 ÷ 已判定 ${s.total} 笔 × 100 = ${value} 分。`);
    if(ctx.matchedTransactions&&ctx.matchedTransactions>s.total){
      const extra=[];
      if(ctx.passive)extra.push(`${ctx.passive} 笔收款等被动记录`);
      if(pending)extra.push(`${pending} 笔待核主动交易`);
      if(ctx.unresolved)extra.push(`${ctx.unresolved} 条角色未定记录`);
      parts.push(`本次共查到 ${ctx.matchedTransactions} 笔交易，其中 ${s.total} 笔为主动发起且结果已确认${extra.length?'，另有 '+extra.join('、')+'不计入评分':''}。`);
    }else if(ctx.batchMax>1){
      parts.push(`该笔批量付款包含 ${ctx.batchMax} 项收款明细，按“同一笔交易只计 1 次”规则仅计为 1 笔主动交易。`);
    }
    if(!s.grade){
      parts.push(`评级至少需要 ${p.minTransactions} 笔可判定主动交易，当前仅 ${s.total} 笔，因此暂不评级。`);
    }
  }else{
    parts.push('未查到该地址主动发起且可判定结果的交易，因此暂无执行分（无分不代表 0 分，也不能证明从未主动交易）。');
    if(ctx.passive)parts.push(`本次查到的 ${ctx.passive} 笔记录均为被动收款，不计入主动执行分。`);
  }
  if(ctx.partial)parts.push('注意：部分历史记录未能完整读取，实际历史可能还有未收录交易。');

  const detail=`<div class="score-method">
    <b>地址执行分　${value} / 100　·　${esc(s.label)}</b>
    <p>${parts.join('')}</p>
    <p>评级门槛：至少 ${p.minTransactions} 笔可判定主动交易才参与评级（A 级 ≥ ${p.A} 分，B 级 ${p.B}–${(p.A-0.1).toFixed(1)} 分，C 级低于 ${p.B} 分）。被动收款、被调用和待核交易不计分，同一交易含多项明细只计 1 次。分数仅描述已确认的执行结果，不代表信用、偿付或履约能力。</p>
    ${print?'':'<div id="score-links"></div>'}</div>`;
  return {card,detail};
}
