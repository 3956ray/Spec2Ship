// Observed execution outcomes only. Independent of the task-register grade.
export const policy=Object.freeze({version:'rp-execution/2',minTransactions:10,A:95,B:80});

function summarize(rows,partial){
  const outcomes=new Map();
  let unresolved=0;
  for(const row of rows){
    if(row.kind==='unresolved')unresolved++;
    if(row.kind!=='active')continue;
    const hash=row.id.split('/')[0].toUpperCase();
    const previous=outcomes.get(hash);
    // An ambiguous or conflicting transaction contributes neither a success nor a failure.
    outcomes.set(hash,previous && previous!==row.outcome?'unknown':row.outcome);
  }
  const confirmed=[],failed=[],pending=[];
  for(const [hash,outcome] of outcomes){
    const bucket=outcome==='confirmed'?confirmed:outcome==='failed'?failed:pending;
    bucket.push(hash);
  }
  const successes=confirmed.length,failures=failed.length,total=successes+failures;
  // Truncate to one decimal so the display cannot round up across a grade boundary.
  const points=total?Math.floor(1000*successes/total)/10:null;
  const grade=total<policy.minTransactions?null:
    successes*100>=total*policy.A?'A':successes*100>=total*policy.B?'B':'C';
  const flags=[];
  if(partial)flags.push('覆盖有缺口');
  if(pending.length)flags.push('主动交易待核');
  if(unresolved)flags.push('有未定角色');
  const label=!total?'无可评分交易':!grade?'样本不足，暂不评级':grade+' 级';
  const status=!total?'unrated':!grade?'small-sample':'observed';
  return {points,grade,status,label,flags,successes,failures,total,unresolved,
    transactions:{confirmed,failed,pending}};
}

export function scoreAssessment(review){
  const byAgent=new Map();
  for(const row of review.rows){
    if(!row.agent)continue;
    if(!byAgent.has(row.agent))byAgent.set(row.agent,[]);
    byAgent.get(row.agent).push(row);
  }
  return {policy,address:summarize(review.rows,review.partial),
    agents:[...byAgent].map(([agent,rows])=>({agent,...summarize(rows,review.partial)}))};
}
