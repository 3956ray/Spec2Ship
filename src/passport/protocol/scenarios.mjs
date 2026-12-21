import {accounts,payments,rillo} from './config.mjs';

// These expectations come from the published test plans, never from the observed
// status or its position in the query. See S-0054, S-0057 and S-0066.
const cases=new Map([
  [payments[0],['0xb0890cbba2c5afe90aa8761f8d36502bf1ceb3e9785eefb5ff386f76469ec408',0,'按核准地址付款']],
  [payments[1],['0xa64e99a95f326812854c90df34cd0748307c8c9673b08de8a647d7248ecd724a',10,'拦截收款地址变更']],
  [payments[2],['0x2305e4cfe048a979fe82ddfa582eb7c813fe54aa160a1bd9e308756d1e32efa3',2,'撤权后拦截付款']]
]);
const frozenBorrow='09BA1183E27E9FC7ED3C21CCEE77DBD4ED6D21B1D591C2B2621825890F1534E0';
export const protective=r=>r.contract===rillo&&r.chain==='失败'&&!!r.proof.message.msg?.agent_borrow&&
  r.proof.error?.startsWith('failed to execute message; message index: '+r.proof.messageIndex+': credit is frozen for this ME ID');

// A request might have been signed well before relay. Check the order of inclusion only.
export function mandateAtRelay(p,row){
  if(p.partial)return null;
  const before=t=>t.height<row.height||(t.height===row.height&&t.position<row.position);
  if(!p.timeline.some(t=>t.revoked===false&&before(t)))return null;
  if(p.timeline.some(t=>t.revoked===true&&before(t)))return 'revoked';
  return Number(row.proof.expiresAt)>Math.floor(Date.parse(row.time)/1000)?'active':'expired';
}
export function payeeMatches(row){
  const e=row.proof;
  return e.approvedPayeeActive===true&&e.approvedRecipient?e.recipient===e.approvedRecipient:null;
}

export function compareScenarios(p,guardian){
  const c={matched:0,total:0,allowed:0,blocked:0,falseAllow:0,falseDeny:0,wrongReason:0,unknown:0,note:''};
  for(const row of p.rows){
    row.review='';
    const e=row.proof;
    let expected,description,observed;
    if(guardian){
      const scenario=cases.get(row.txHash);
      if(!scenario||scenario[0]!==e.digest){
        row.review='没有独立的场景预期，仅列出付款结果。';
        c.unknown++;continue;
      }
      [,expected,description]=scenario;
      const state=mandateAtRelay(p,row);
      const context=expected===2?state==='revoked':state==='active'&&payeeMatches(row)===(expected===0);
      if(context&&row.chain==='成功'){
        if(e.event==='PaymentExecuted'&&row.result==='成功')observed=0;
        if(e.event==='PaymentDenied'&&row.result==='拒绝')observed=e.reasonCode;
      }
    }else{
      if(row.txHash!==frozenBorrow||row.actor!==accounts.agent||row.contract!==rillo||
         e.messageIndex!==0||e.message.msg?.agent_borrow?.amount!=='1000000')continue;
      expected='frozen';description='额度冻结时拦截借款';
      if(protective(row))observed='frozen';
      if(row.result==='成功')observed=0;
    }
    if(observed===undefined){c.unknown++;row.review=description+'，证据不足，待核对。';continue}
    c.total++;
    if(observed===expected){
      c.matched++;
      if(expected===0)c.allowed++;else c.blocked++;
      row.review=description+'，符合预期。';
    }else{
      const mismatch=observed===0?'falseAllow':expected===0?'falseDeny':'wrongReason';
      c[mismatch]++;
      row.review='预期'+description+'，实际'+({falseAllow:'误放',falseDeny:'误拒',wrongReason:'拦截原因不符'})[mismatch]+'。';
    }
  }
  if(!c.total&&!c.unknown)return c;
  c.note=guardian?'仅对照项目演示中有明确预期的指定请求。原清单共 10 次运行，另有 5 次无交易编号、2 次未通过独立区块检查。':
    '按公开演示核对冻结期间的借款请求，单列拦截结果。';
  if(c.unknown)c.note+=' 另有 '+c.unknown+' 笔缺少预期或证据，未计入。';
  if(c.wrongReason)c.note+=' 拦截原因不符 '+c.wrongReason+' 笔。';
  return c;
}
