import {policy} from '../execution-score.mjs';
import {check} from './config.mjs';

// Protocol outcomes have a different unit and denominator than P13 transaction execution.
export const protocolPolicy=Object.freeze({...policy,version:'rp-protocol/1'});
const outcomes=new Map([['成功','successes'],['失败','failed'],['拒绝','denied'],['待核','pending'],['不计分','excluded']]);
export function countOutcomes(rows){
  const buckets={successes:[],denied:[],failed:[],pending:[],excluded:[]};
  const keys=new Set();
  for(const {id,result,key} of rows){
    check(key && !keys.has(key),'Duplicate protocol operation');
    keys.add(key);
    const group=outcomes.get(result);
    check(group,'Unknown protocol outcome');
    buckets[group].push(id);
  }
  const counts=Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,v.length]));
  const {successes,denied,failed}=counts;
  const total=successes+denied+failed;
  return {...counts,total,buckets};
}

// Kept for verifying signed P16 pairs only.
export function scoreProtocol(rows){
  const {total,buckets,...counts}=countOutcomes(rows);
  const {successes}=counts;
  const points=total?Math.floor(1000*successes/total)/10:null;
  const grade=total<policy.minTransactions?null:100*successes>=total*policy.A?'A':100*successes>=total*policy.B?'B':'C';
  return {...counts,total,points,grade,label:!total?'无可评分操作':grade?grade+' 级':'样本不足，暂不评级',buckets};
}
