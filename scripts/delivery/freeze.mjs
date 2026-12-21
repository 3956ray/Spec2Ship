import {format,legacyFormat,freezeProtocol,inspectProtocol} from '../../src/passport/protocol/index.mjs';
import {scoreAssessment} from '../../src/passport/execution-score.mjs';
import {assess} from '../../src/passport/assessment.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {assertReportId} from '../../src/issuance/receipt.ts';
import {collectActivity} from '../collect-activity.mjs';
import {parseBase,validateAddress} from '../collect-subject.mjs';

export const digest = bytes=>createHash('sha256').update(bytes).digest('hex');
export const names = {funds:'资金收付',identity:'身份与授权',staking:'质押与治理',protocol:'合约与协议操作',unclassified:'待分类'};
export const outcomes={confirmed:'已核实',failed:'失败',unknown:'待核'};
export const idFor = i=>'T'+String(i+1).padStart(2,'0');

// Compare the bytes and interpretation actually going into this edition, never a refetched primary.
function forHeight(report,src,height) {
  const {network,subject,ruleVersion}=report;
  const block=src.blocks.find(b=>b.height===height);
  if(!block) throw Error('No block for comparison');
  const {blockHash,parentHash,time,manifest}=block;
  const rows=list=>list.filter(m=>m.height===height).sort((a,b)=>a.txHash.localeCompare(b.txHash)||a.messageIndex-b.messageIndex);
  return {network,subject,ruleVersion,blockHash,parentHash,time,manifest,activities:rows(report.activities),matches:rows(src.matches)};
}

export async function corroborate(report,src,secondary,collect=collectActivity) {
  const check={origin:null,checked:[],unavailable:[],status:'single'};
  if(!secondary) return check;
  check.origin=new URL(parseBase(secondary)).origin;
  if(check.origin===src.sourceOrigin) throw Error('Different origins required');
  for(const {height} of src.blocks) {
    let other;
    try {
      other=await collect({node:secondary,address:src.address,fromHeight:height,throughHeight:height});
    } catch(error) {
      if(!/fetch failed|^Node read failed|Timeout|aborted|^Missing receipt page/.test(error.message)) throw error;
      check.unavailable.push(height);
      continue;
    }
    if(!isDeepStrictEqual(forHeight(report,src,height),forHeight(other.report,JSON.parse(other.evidence),height)))
      throw Error('Source conflict at block '+height);
    check.checked.push({height,sha256:digest(other.evidence)});
  }
  check.status=check.unavailable.length || !check.checked.length ? 'unverified':'matched-blocks';
  return check;
}

// Trust comes from local configuration, never from an uploaded report.
export function localPins(){
  return {authority:process.env.SPEC2SHIP_AUTHORITY,witness:process.env.SPEC2SHIP_WITNESS};
}

// Reproduce historical signed labels only when verifying a v1 score.
function recomputeScore(model){
  const scoring=scoreAssessment(model.assessment);
  if(model.scoring?.policy?.version==='rp-execution/1'){
    scoring.policy={...scoring.policy,version:'rp-execution/1'};
    for(const result of [scoring.address,...scoring.agents]){
      if(result.grade && result.flags.length){
        result.status='provisional';
        result.label='暂定 '+result.label;
      }
    }
  }
  return scoring;
}

export function inspect(model) {
  const {activity:r,reportId,revision,network,subject,throughHeight,ruleVersion,check}=model;
  assertReportId(reportId);
  if(model.format===format||model.format===legacyFormat)return inspectProtocol(model);
  validateAddress(subject.value);
  const c=r.coverage, raw=Buffer.from(model.evidence,'base64'), src=JSON.parse(raw);
  if(r.synthetic&&model.purpose!=='local-demo'||!Number.isSafeInteger(revision)||revision<1||!['pilot','local-demo'].includes(model.purpose)||
     !['index','blocks'].includes(c.mode)||!['me-chain','mechain_400-1'].includes(network)||
     r.network!==network||network!==src.network||subject.kind!=='address'||!isDeepStrictEqual(subject,r.subject)||
     src.address!==subject.value||throughHeight!==c.throughHeight||throughHeight!==r.throughHeight||
     ruleVersion!==r.ruleVersion||digest(raw)!==r.sources[0].sha256||!isDeepStrictEqual(c,src.coverage)||
     c.blocksRead!==src.blocks.length||r.activities.length!==c.matchedMessages||src.matches.length!==c.matchedMessages||
     !['single','unverified','matched-blocks'].includes(check.status)) throw Error('Invalid frozen scope or source');
  const indexes=src.discovery?.indexes??[];
  const unreadable=indexes.reduce((n,i)=>n+(i.unreadable?.length??0),0);
  if(c.mode==='index' && (indexes.length!==7||src.discovery.snapshot.height!==throughHeight||
      src.discovery.snapshot.network!==network||!isDeepStrictEqual(indexes.filter(i=>!i.complete).map(i=>i.key),c.gaps))||
      c.mode==='blocks' && c.blocksRead!==c.throughHeight-c.fromHeight+1||
      c.partial!==Boolean(unreadable||c.gaps.length||c.missingHeights.length||c.unresolved.length))
    throw Error('Coverage mismatch');
  const times=new Map(src.blocks.map(b=>[b.height,b.time]));
  const seen=new Set(), txs=new Set(), counts={confirmed:0,failed:0,unknown:0};
  let outputs=0;
  const rows=r.activities.map((a,i)=>{
    const record=src.matches[i],key=a.txHash+'/'+a.messageIndex;
    if(seen.has(key)||!times.has(a.height)||!Object.hasOwn(names,a.category)||!Object.hasOwn(outcomes,a.outcome)||
      !/^[A-F0-9]{64}$/i.test(a.txHash)||['height','txHash','messageIndex','messageType'].some(k=>a[k]!==record[k])||
      a.outcome==='confirmed' && record.code!==0||
      a.outcome!=='confirmed' && a.amounts.length) throw Error('Evidence mismatch '+key);
    if(a.outputs){
      const sender=record.inputs.length===1 && record.inputs[0].address===subject.value;
      const expected=record.outputs.map((o,outputIndex)=>({...o,outputIndex})).filter(o=>sender||o.address===subject.value);
      if(!isDeepStrictEqual(expected,a.outputs)) throw Error('Batch output mismatch');
    }
    if(a.category==='funds'&&a.outcome==='confirmed') outputs+=a.outputs?.length??1;
    seen.add(key);txs.add(a.txHash); counts[a.outcome]++;
    return {...a,id:idFor(i),time:times.get(a.height),record};
  });
  if(outputs!==c.confirmedOutputs||txs.size!==c.matchedTransactions) throw Error('Invalid totals');
  if(model.assessment!==undefined || model.agentProof!==undefined){
    const expected=assess(r,src.matches,model.agentProof,localPins());
    if(!isDeepStrictEqual(expected,model.assessment))throw Error('Assessment mismatch');
  }
  if(model.format==='spec2ship/activity-pair/3'){
    if(!model.assessment||!isDeepStrictEqual(model.scoring,recomputeScore(model)))
      throw Error('Execution score mismatch');
  }else if(model.format!=='spec2ship/activity-pair/2'||model.scoring!==undefined)throw Error('Invalid score format');
  return {rows,src,counts,unreadable};
}

export async function freeze({report,evidence,protocolInput},{issuer,purpose='local-demo',reportId='RP-'+randomUUID(),revision=1,secondary,agentProof,reason=''}){
  if(protocolInput){
    assertReportId(reportId);
    if(agentProof||secondary)throw Error('Protocol preview uses a single captured source and separate attribution');
    return freezeProtocol(protocolInput,{reportId,issuer,purpose,revision});
  }
  report=JSON.parse(JSON.stringify(report));
  const {subject,network,throughHeight,ruleVersion}=report;
  const check=await corroborate(report,JSON.parse(evidence),secondary);
  const model={format:'spec2ship/activity-pair/3',reportId,revision,reason,issuer,purpose,network,subject,throughHeight,
    ruleVersion,preparedAt:new Date().toISOString(),activity:report,evidence:evidence.toString('base64'),check};
  if(agentProof)model.agentProof=agentProof;
  model.assessment=assess(report,JSON.parse(evidence).matches,agentProof,localPins());
  model.scoring=scoreAssessment(model.assessment);
  inspect(model);
  return model;
}
