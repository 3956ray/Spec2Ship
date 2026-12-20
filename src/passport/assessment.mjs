import {createHash} from 'node:crypto';
import {getAddress,verifyMessage,ZeroAddress} from 'ethers';

const active = new Set(['付款方','调用方','质押账户','委托质押账户','提交账户','签发方']);
const passive = new Set(['收款方','被调用合约']);
const hash = value => createHash('sha256').update(value).digest('hex');
const validHeight = n => Number.isSafeInteger(n) && n>0;
const key = row => row.txHash.toUpperCase()+'/'+row.messageIndex;
const tuple = g => [g.network,g.address,g.agent,g.messageType,g.role,g.start,g.end,g.revokedAt];
export const grantText = g => JSON.stringify(['rp/grant/1',...tuple(g)]);
export const witnessText = p => JSON.stringify(['rp/witness/1',p.evidenceSha256,p.asOf,p.grants.map(g=>
  [tuple(g),g.signature,g.actions.map(a=>[a.height,a.txHash,a.messageIndex,a.payloadSha256])])]);

function exact(obj,keys){
  if(!obj||typeof obj!=='object'||JSON.stringify(Object.keys(obj).sort())!==JSON.stringify(keys.split(' ').sort()))
    throw Error('Malformed proof fields');
}

// External pins are never inferred from the proof. The witness signs the entire
// snapshot-specific set, so deleting a competing claim breaks the signature.
function verifyClaims(r,p,pins){
  const claims=new Map();
  if(!p) return claims;
  if(!pins?.authority||!pins?.witness)throw Error('Independent authority and witness pins required');
  exact(p,'evidenceSha256 asOf grants signature');
  const authority=getAddress(pins.authority), witness=getAddress(pins.witness);
  if(authority===witness||[authority,witness].includes(ZeroAddress)) throw Error('Independent witness required');
  if(!validHeight(p.asOf)||p.asOf!==r.throughHeight||p.evidenceSha256!==r.sources[0].sha256||
    !Array.isArray(p.grants)||!p.grants.length||p.grants.length>256||
    verifyMessage(witnessText(p),p.signature)!==witness)throw Error('Wrong snapshot or witness');
  for(const g of p.grants){
    exact(g,'network address agent messageType role start end revokedAt signature actions');
    if(g.network!==r.network||g.address!==r.subject.value||typeof g.agent!=='string'||!/^[a-zA-Z0-9._-]{1,48}$/.test(g.agent)||
      typeof g.messageType!=='string'||!active.has(g.role)||!validHeight(g.start)||!validHeight(g.end)||g.start>g.end||
      !(g.revokedAt===null||validHeight(g.revokedAt))||verifyMessage(grantText(g),g.signature)!==authority)
      throw Error('Invalid grant or authority');
    for(const a of g.actions){
      exact(a,'height txHash messageIndex payloadSha256');
      if(!validHeight(a.height)||!Number.isSafeInteger(a.messageIndex)||a.messageIndex<0||
        typeof a.txHash!=='string'||!/^[0-9a-f]{64}$/i.test(a.txHash)||typeof a.payloadSha256!=='string'||
        !/^[0-9a-f]{64}$/i.test(a.payloadSha256))throw Error('Invalid action');
      const k=key(a);
      claims.set(k,claims.has(k)?null:{g,a});
    }
  }
  return claims;
}

function aggregate(rows){
  const groups=new Map();
  for(const row of rows){
    if(row.kind!=='active')continue;
    const {category,action,messageType,role,outcome}=row;
    const id=JSON.stringify([category,action,messageType,role]);
    if(!groups.has(id))groups.set(id,{category,action,messageType,role,confirmed:0,failed:0,unknown:0});
    groups.get(id)[outcome]++;
  }
  return Array.from(groups.values(),group=>{
    const denominator=group.confirmed+group.failed;
    return {...group,denominator,rate:denominator?group.confirmed/denominator:null};
  });
}

export function assess(r,records,proof=null,pins=null){
  const claims=verifyClaims(r,proof,pins);
  const seen=new Set(), agents=new Map();
  const rows=r.activities.map((row,i)=>{
    const rec=records[i],id=key(row);
    if(seen.has(id)||!rec||rec.height!==row.height||rec.txHash!==row.txHash||
      rec.messageIndex!==row.messageIndex||rec.messageType!==row.messageType||
      !['unknown','confirmed','failed'].includes(row.outcome))throw Error('Invalid message binding');
    seen.add(id);
    const roles=row.roles.filter(v=>active.has(v));
    const kind=row.category==='unclassified'?'unresolved':roles.length===1?'active':
      row.roles.length&&row.roles.every(v=>passive.has(v))?'passive':'unresolved';
    const {action,category,messageType,outcome}=row,role=roles[0]??row.roles.join('、');
    const result={id,action,category,messageType,outcome,role,kind,agent:null};
    function reason(){
      if(kind!=='active')return kind;
      if(outcome==='unknown')return 'unknown';
      if(r.coverage.partial)return 'partial';
      if(!claims.has(id))return 'no-proof';
      const claim=claims.get(id);
      if(!claim)return 'conflict';
      const {g,a}=claim;
      if(g.messageType!==messageType||g.role!==role||a.height!==row.height||a.payloadSha256!==rec.payloadSha256)
        return 'mismatch';
      if(a.height<g.start||a.height>g.end||g.revokedAt!==null&&a.height>=g.revokedAt)return 'outside-grant';
      result.agent=g.agent;
      if(!agents.has(g.agent))agents.set(g.agent,[]);
      agents.get(g.agent).push(result);
      return 'attested';
    }
    result.reason=reason();
    return result;
  });
  if(records.length!==rows.length||[...claims.keys()].some(id=>!seen.has(id)))throw Error('Unmatched action');
  return {version:'rp-assessment/1',network:r.network,address:r.subject.value,throughHeight:r.throughHeight,
    evidenceSha256:r.sources[0].sha256,partial:r.coverage.partial,proofSha256:proof?hash(witnessText(proof)):null,
    rows,groups:aggregate(rows),agents:[...agents].map(([agent,list])=>({agent,count:list.length,groups:aggregate(list)}))};
}
