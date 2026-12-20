import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {receive} from '../../scripts/delivery/pair.mjs'
import {readPairBundle} from '../../scripts/verify-pair.mjs'
import {one} from './db.mjs'
import {checkPair,contract,ensure,sha,signEnvelope,authenticateEnvelope} from './proof.mjs'

// Extract the small projection once, after verification and score recomputation.
function facts(data){
  const score=data.scoring.protocol??data.scoring.address
  const c=data.activity.coverage
  const scope=[data.format,data.network,data.subject.value,data.purpose,data.ruleVersion,
    data.scoring.policy.version,data.protocolInput?.kind,c.mode,c.fromHeight,c.fromDate]
  const guardian=data.protocolInput?.kind==='guardian'
  const key=guardian?[data.protocol.identity.owner,data.protocol.identity.agentId,
    data.protocol.identity.contract,data.protocolInput.history.from]:[]
  return {version:2,scope:[...scope,...key].map(x=>x??null),height:data.throughHeight,until:c.throughDate??null,
    cutoff:data.protocol?.cutoff??data.activity.cutoffTime??null,
    requests:guardian?c.transactions.slice().sort():[],
    score:{points:score.points??null,grade:score.grade??null}}
}
async function initial(db,digest,info,blocked=false){
  await db.query('INSERT INTO report_series(root,revoked) VALUES($1,$2) ON CONFLICT DO NOTHING',[digest,blocked])
  await db.query('INSERT INTO report_versions VALUES($1,1,$1,1,$2) ON CONFLICT DO NOTHING',[digest,info])
}
// Idempotent P21 adoption, also for expired inventory. Never extend original validity.
export async function adopt(db){
  for(;;){
    const row=await one(db,`SELECT a.*,v.root FROM artifacts a LEFT JOIN report_versions v USING (digest)
      WHERE v.digest IS NULL OR v.facts->>'version' IS DISTINCT FROM '2' LIMIT 1 FOR UPDATE OF a`)
    if(!row)return
    const v=await receive(row.html,row.pdf,row.trust)
    ensure(v.htmlSha256===row.digest&&sha(row.pdf)===row.trust.pdfSha256,'原库存摘要不符',409)
    const bundle=readPairBundle(row.html)
    ensure(+row.expires===bundle.receipt.message.expiresAt*1000,'原库存期限不符',409)
    const info=facts(JSON.parse(Buffer.from(bundle.data,'base64')))
    if(row.root)await db.query('UPDATE report_versions SET facts=$2 WHERE digest=$1',[row.digest,info])
    else await initial(db,row.digest,info,row.blocked)
  }
}
async function ingest(db,{html,pdf,trust},first=false){
  ensure(html.length<=16000000&&pdf.length<=16000000,'交付包超过本机试用范围',413)
  const pin=contract(trust,pdf)
  ensure(!trust.pdfSha256||trust.pdfSha256===pin.pdfSha256,'文件与预期摘要不符',409)
  const v=await checkPair(html,pdf,pin)
  ensure(v.purpose==='local-demo','测试商店只接受试阅件',409)
  const digest=v.htmlSha256,info=facts(v.data)
  const saved=await db.query(`INSERT INTO artifacts(digest,trust,html,pdf,expires)
    VALUES($1,$2,$3,$4,to_timestamp($5)) ON CONFLICT DO NOTHING`,[digest,pin,html,pdf,v.expires])
  if(first&&saved.rowCount)await initial(db,digest,info)
  else if(!first)ensure(saved.rowCount===1,'不能复用旧报告',409)
  return {digest,info,pin}
}
export async function stock(db,pair){
  const {digest}=await ingest(db,pair,true)
  const head=await one(db,`SELECT v.digest FROM report_versions v JOIN report_series s USING(root,edition)
    JOIN artifacts a ON v.digest=a.digest WHERE v.digest=$1 AND NOT s.revoked AND NOT a.blocked FOR SHARE OF s`,[digest])
  ensure(head,'不可重新上架失效版次',409)
  return digest
}
// Every publication takes an exclusive lock on the series. Readers acquire the shared
// lock before inspecting mutable state in a fresh READ COMMITTED statement.
export async function lockSeries(db,digest,write=false){
  const s=await one(db,`SELECT s.*,v.edition AS requested,v.generation,v.facts FROM report_versions v
    JOIN report_series s USING(root) WHERE v.digest=$1 FOR ${write?'UPDATE':'SHARE'} OF s`,[digest])
  ensure(s,'未登记此版报告',404)
  return s
}
export function checkedChange(event,pin){
  const change=authenticateEnvelope('report change',event.proof,pin)
  ensure(change.id===event.id&&change.root===event.root&&change.seq===event.seq,'版本记录不一致',409)
  return change
}
export async function publishChange(db,merchant,{expected,kind,reason,pair,observation}){
  const revoke=kind==='revoked',correction=kind==='correction'
  ensure((revoke||correction||kind==='refresh')&&typeof reason==='string'&&reason.trim()&&
    reason.length<=140&&!/[\x00-\x1f]/.test(reason)&&/^[a-f0-9]{64}$/.test(expected))
  ensure(revoke?!pair:!!pair)
  const s=await lockSeries(db,expected,true)
  ensure(!s.revoked&&s.requested===s.edition,'报告已撤销或已有更新，请重新核对',409)
  const previous=await one(db,'SELECT trust,blocked FROM artifacts WHERE digest=$1',[expected])
  ensure(revoke||!previous.blocked,'报告已停用',409)
  const seq=s.edition+1
  let next
  if(!revoke){
    next=await ingest(db,pair)
    const {info}=next
    ensure(isDeepStrictEqual(info.scope,s.facts.scope),'地址、网络、范围或评分口径不同',409)
    const sameDate=info.until===s.facts.until
    const laterDate=info.until&&s.facts.until&&info.until>s.facts.until
    const nextRequests=new Set(info.requests)
    ensure(correction?isDeepStrictEqual(s.facts.requests,info.requests):
      s.facts.requests.every(hash=>nextRequests.has(hash)),'指定付款请求范围已变化',409)
    ensure(correction?(info.height===s.facts.height&&sameDate&&info.cutoff===s.facts.cutoff):
      (info.height>s.facts.height&&(sameDate||laterDate)&&
        (!s.facts.cutoff||Date.parse(info.cutoff)>=Date.parse(s.facts.cutoff))),
      '观察截止点与更新类型不符',409)
    await db.query('INSERT INTO report_versions VALUES($1,$2,$3,$4,$5)',
      [s.root,seq,next.digest,correction?s.generation:seq,info])
    await db.query('UPDATE catalog SET digest=$2 WHERE digest=$1',[expected,next.digest])
  }
  if(revoke)await db.query('UPDATE artifacts SET blocked=true WHERE digest IN (SELECT digest FROM report_versions WHERE root=$1)',[s.root])
  else if(correction)await db.query('UPDATE artifacts SET blocked=true WHERE digest=$1',[expected])
  const edition=revoke?s.edition:seq
  await db.query('UPDATE report_series SET edition=$2,revoked=$3 WHERE root=$1',[s.root,edition,revoke])
  // An operator change fences any concurrent automatic publication. Require
  // re-enrolment after independently inspecting the replacement baseline.
  if(!observation)await db.query('UPDATE report_monitors SET enabled=false,lease=NULL,deadline=NULL WHERE root=$1',[s.root])
  const id=randomUUID(),score=next?.info.score??null,previousScore=s.facts.score
  const proof=await signEnvelope('report change',{id,root:s.root,kind,seq,edition,reason:reason.trim(),
    ...(observation?{observation}:{}),previous:previous.trust,latest:next?.pin??null,previousScore,score,
    scoreChanged:!revoke&&!isDeepStrictEqual(score,previousScore),createdAt:new Date().toISOString()},merchant.signer)
  await db.query('INSERT INTO report_events(id,root,seq,proof) VALUES($1,$2,$3,$4)',[id,s.root,seq,proof])
  return proof
}
