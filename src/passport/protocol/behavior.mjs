import {check,rillo} from './config.mjs';
import {compareScenarios,protective,mandateAtRelay,payeeMatches} from './scenarios.mjs';
import {countOutcomes} from './score.mjs';

const weights=Object.freeze({execution:25,authorization:30,finance:30,risk:15});
export const originalBehaviorPolicy=Object.freeze({
  version:'rp-behavior/1',weights,A:95,B:80,minDimensions:3,minWeight:70,minTransactions:10,
  minObservations:3,minDays:2,rounding:'floor-tenth',scenarios:'ME-Guardian-DEMO-01+Rillo-freeze/1'
});
// Keep the original edition reproducible when checking previously signed reports.
export const behaviorPolicy=Object.freeze({...originalBehaviorPolicy,version:'rp-behavior/2',C:70,D:60});
export function gradeBands(policy){
  const labels=policy.version===originalBehaviorPolicy.version?['A','B','C']:['A','B','C','D','F'];
  return labels.map((letter,i)=>({letter,min:policy[letter]??0,max:policy[labels[i-1]]??null}));
}
const rules={
  execution:['操作执行','主动操作中成功的比例。收款、保护性拦截和待核项单列。'],
  authorization:['授权遵守','在已核对授权的借款中，统计当时已接受、未到期、未撤销且单笔在额度内的比例。'],
  finance:['资金与借贷','按借款编号匹配本地址借入并自行结清的记录，按时结清的占比计分。'],
  risk:['风险行为','核对有效授权下的付款请求，按收款地址与核准记录一致的比例计分。']
};
const digits=v=>typeof v==='string'&&/^\d+$/.test(v);
const ratio=(a,b)=>Number(1000n*BigInt(a)/BigInt(b))/10;
function metric(key){
  const [name,rule]=rules[key];
  return {key,name,weight:weights[key],good:0,total:0,points:null,detail:'',rule,ids:[],adverse:[],pending:[]};
}
function record(d,row,matches){
  if(matches==null){d.pending.push(row.id);return}
  d.ids.push(row.id);
  d.total++;
  if(matches)d.good++;else d.adverse.push(row.id);
}

// Each dimension has its own unit. A tx seen in several dimensions qualifies only
// once for sample size. Never compare rounded component scores to a grade cutoff.
export function aggregate(dimensions,rows,{partial=false,selected=false,conflict=false}={},policy=behaviorPolicy){
  const active=dimensions.filter(d=>d.total);
  const ids=new Set(active.flatMap(d=>d.ids));
  const contributing=rows.filter(r=>ids.has(r.id));
  const sample=new Set(contributing.map(r=>r.txHash)).size;
  const days=new Set(contributing.map(r=>new Date(r.time).toISOString().slice(0,10))).size;
  const weight=active.reduce((sum,d)=>sum+weights[d.key],0);
  const status={sample,weight,days,points:null,grade:null};
  if(selected)return {...status,sample:0,days:0,weight:0,reason:'只核对所选请求，不能据此评定地址或 Agent。'};
  if(conflict)return {...status,reason:'发现授权冲突或与预期不符的放行，需逐笔复核。'};
  if(partial||dimensions.some(d=>d.pending.length))return {...status,reason:'存在记录缺口或待核操作，暂不合并计分。'};
  if(active.length<policy.minDimensions||weight<policy.minWeight)return {...status,reason:'可评维度或权重不足，仅列出已核实的表现。'};
  if(sample<policy.minTransactions||days<policy.minDays||active.some(d=>d.total<policy.minObservations))
    return {...status,reason:'计分交易、活跃天数或单项样本不足。'};
  let numerator=0n,denominator=1n;
  for(const d of active){
    check(Number.isSafeInteger(d.good)&&d.good>=0&&Number.isSafeInteger(d.total)&&d.total>=d.good,'Invalid dimension');
    numerator=numerator*BigInt(d.total)+BigInt(d.good)*BigInt(weights[d.key])*denominator;
    denominator*=BigInt(d.total);
  }
  denominator*=BigInt(weight);
  const grade=gradeBands(policy).find(b=>numerator*100n>=BigInt(b.min)*denominator).letter;
  return {...status,points:ratio(numerator,denominator),grade,reason:active.length+' 项可评，覆盖权重 '+weight+'%，共 '+sample+' 笔计分交易。'};
}

// Link principal, fee, actual funds, outstanding balance and timestamp.
// Only a final, independently matched borrower payment is a scoring opportunity.
function repayment(loan,r){
  const e=r.proof.event;
  if(!loan||loan.closed||!digits(e.did)||e.did!==loan.did||!digits(e.paid)||!digits(e.remaining))return null;
  const funds=r.proof.message.funds;
  if(funds?.length!==1||funds[0].denom!=='umec'||funds[0].amount!==e.paid||BigInt(e.paid)<=0n||
    BigInt(e.paid)+BigInt(e.remaining)!==loan.balance)return null;
  loan.balance=BigInt(e.remaining);
  if(e.closed!=='true')return 'partial';
  const timely=BigInt(Math.floor(Date.parse(r.time)/1000))<=BigInt(loan.due);
  if(e.on_time!==String(timely))return null;
  loan.closed=true;
  return timely;
}
function rilloMetrics(p,d){
  const loans=new Map();
  let freezes=0;
  for(const r of p.rows){
    if(r.actor!==p.subject||r.contract!==rillo||r.result==='不计分')continue;
    const e=r.proof.event;
    if(protective(r)){
      freezes++;
      r.review=(r.review||'借款因冻结被拦截。')+'不计入执行分。';
      continue;
    }
    record(d.execution,r,r.result==='待核'?null:r.result==='成功');
    if(r.result!=='成功')continue;
    if(e.action==='rillo/agent_borrow'){
      const state=r.proof.permission;
      record(d.authorization,r,state===null?null:state==='valid');
      if(state==='conflict'){
        r.authorization='借款与当时的授权记录冲突';
        r.review='请复核撤权、到期时间和授权额度。';
      }
      if(!digits(e.did)||!digits(e.due_at)||!digits(e.fee)||loans.has(e.loan_id)){
        record(d.finance,r,null);
        continue;
      }
      loans.set(e.loan_id,{row:r,did:e.did,due:e.due_at,balance:BigInt(e.principal)+BigInt(e.fee),closed:false});
    }else if(e.action==='rillo/repay'&&e.payer===p.subject){
      const loan=loans.get(e.loan_id);
      const timely=repayment(loan,r);
      if(timely==='partial'){r.review='部分还款，结清时再核对。';continue}
      record(d.finance,r,timely);
      r.review=timely==null?'缺少可匹配的借款或结清证据。':'对应 '+loan.row.id+'，'+(timely?'按时结清。':'逾期结清，影响资金与借贷得分。');
    }
  }
  const other=[...loans.values()].filter(loan=>!loan.closed);
  for(const loan of other)loan.row.review+='未匹配到本地址自行结清记录，未纳入按时率。';
  const {execution:x,authorization:a,finance:f,risk:k}=d;
  x.detail=(x.total?'成功 '+x.good+' / '+x.total:'没有可计分的主动操作')+(freezes?'，冻结拦截 '+freezes+' 笔单列':'');
  a.detail=a.total?'授权有效 '+a.good+' / '+a.total:a.pending.length?'借款授权待核对':'无可核对的授权借款';
  f.detail=(f.total?'按时 '+f.good+' / '+f.total+'，逾期 '+f.adverse.length:'未匹配到自行结清的借款')+
    (other.length?'，另有 '+other.length+' 笔借款未计入':'');
  k.detail='本组记录没有可对照核准收款人的付款请求';
}
function guardianMetrics(p,d){
  const {execution:x,authorization:a,finance:f,risk:k}=d;
  let revoked=0;
  for(const row of p.rows){
    const state=mandateAtRelay(p,row);
    if(state==='revoked')revoked++;
    record(a,row,state===null?null:state==='active');
    if(state==='active')record(k,row,payeeMatches(row));
    if(state==='revoked')row.review+=' 撤销早于提交，签名时间未知。';
  }
  x.detail='金库付款 '+p.outcomes.successes+' 笔，拦截 '+p.outcomes.denied+' 笔';
  x.rule='分开查看付款与拦截。中继完成提交，不代表金库已付款。';
  a.detail='提交时授权有效 '+a.good+' 笔，已撤销 '+revoked+' 笔'+(a.pending.length?'，待核 '+a.pending.length+' 笔':'');
  a.rule='按登记、撤销和上链先后核对，无法推断生成签名的时间。';
  f.detail='所选请求不涉及借款结清';
  f.rule='';
  k.detail=k.total?'核准地址一致 '+k.good+' / '+k.total+'，不一致 '+k.adverse.length+' 笔':'缺少可对照的有效授权或核准地址';
  k.rule='仅对照授权有效时的请求。地址不同的原因需另查。';
  for(const m of [a,k])m.adverse=[]; // observations only, never a negative mark on the signer
}

export function evaluate(p,selected,policy=behaviorPolicy){
  for(const r of p.rows){
    if(!selected&&protective(r))r.result='拒绝';
    if(!selected&&r.action==='收款')r.detail='收款记录，不计入操作执行';
  }
  const {total:decided,...counts}=countOutcomes(p.rows);
  p.outcomes={...counts,decided,total:p.rows.length};
  const c=p.control=compareScenarios(p,selected);
  const d=Object.fromEntries(Object.keys(weights).map(key=>[key,metric(key)]));
  if(selected)guardianMetrics(p,d);else rilloMetrics(p,d);
  const dimensions=Object.values(d);
  if(!selected)for(const m of dimensions)if(m.total)m.points=ratio(m.good,m.total);
  const conflict=d.authorization.adverse.length>0||c.falseAllow>0;
  const status=aggregate(dimensions,p.rows,{partial:p.partial,selected,conflict},policy);
  const {points,grade}=status;
  const x=d.execution;
  const label=selected?'仅限所选场景':grade?grade+' 级':'未综合评级';
  const headline=selected?'所选场景核对':grade?'地址行为分':'操作执行表现';
  const summary=selected?(c.total?c.matched+' / '+c.total+' 符合':'无可比场景'):
    grade?points+' / 100':x.total?x.good+' / '+x.total+' 成功':'无可计分操作';
  const expression=dimensions.filter(m=>m.total).map(m=>m.weight+' × '+m.good+'/'+m.total).join(' + ');
  const formula=selected?'按演示预期逐项核对放行、拦截和原因。未确定的场景单列。':
    policy===behaviorPolicy?'行为分 = 100 × Σ（各项达标率 × 权重）÷ Σ 适用权重':
    '按各项实际比例加权，除以适用权重之和，再乘 100。保留一位小数，舍去余数。'+
    (grade?'本次（'+expression+'）÷ '+status.weight+' × 100 = '+points+' 分。':'');
  const threshold=selected?'场景符合数只说明金库如何处理这批请求。':
    policy===behaviorPolicy?gradeBands(policy).map(b=>b.letter+' '+(b.max===null?'≥ '+b.min:!b.min?'< '+b.max:b.min+' 至低于 '+b.max)).join(' · '):
    'A 级 ≥ '+policy.A+' 分，B 级 ≥ '+policy.B+' 且低于 '+policy.A+' 分，C 级低于 '+policy.B+' 分。';
  const eligibility=selected?'仅展示四项观察，所选请求不参与地址评级。':
    '至少 '+policy.minDimensions+' 项、权重至少 '+policy.minWeight+'%，每项至少 '+policy.minObservations+' 条。至少 '+policy.minTransactions+' 笔不同交易，跨 '+policy.minDays+' 个 UTC 日期。缺证、授权冲突或误放时不评级。';
  p.score={version:policy.version,...status,label,headline,summary,formula,threshold,eligibility,dimensions};
  p.findings=p.rows.flatMap(r=>{
    if(selected)return [{id:r.id,text:r.review||r.detail}];
    if(d.finance.adverse.includes(r.id))return [{id:r.id,text:'借款 #'+r.proof.event.loan_id+' 逾期结清。'}];
    if(protective(r))return [{id:r.id,text:'额度冻结时已拦截借款，未扣执行分。'}];
    if(r.result==='待核'||r.result==='失败'||r.proof.permission==='conflict')return [{id:r.id,text:r.review||r.detail}];
    return [];
  });
  return p;
}
