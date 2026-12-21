import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {receive,demoPair} from '../../scripts/delivery/pair.mjs'
import {readPairBundle} from '../../scripts/verify-pair.mjs'
import {collection,format} from '../passport/protocol/index.mjs'
import {one,audit} from './db.mjs'
import {authenticateEnvelope,ensure,uuid,sha} from './proof.mjs'
import {lockSeries,publishChange} from './versions.mjs'

const purchasers=`EXISTS(SELECT 1 FROM report_versions v JOIN orders o USING(digest)
  JOIN grants g ON g.id=o.grant_id WHERE v.root=m.root AND o.payment IN ('paid','due') AND NOT g.revoked AND g.expires>now())`
async function baseline(db,digest){
  const row=await one(db,'SELECT * FROM artifacts WHERE digest=$1 AND NOT blocked',[digest])
  ensure(row,'监测基线已停用')
  // An expired edition is historical evidence only. Never extend its validity.
  const result=await receive(row.html,row.pdf,row.trust)
  ensure(result.htmlSha256===digest&&sha(row.pdf)===row.trust.pdfSha256,'监测基线不一致')
  const data=JSON.parse(Buffer.from(readPairBundle(row.html).data,'base64'))
  ensure(data.format===format&&!data.protocol.partial&&!data.protocolInput.external,'需要完整的测试网协议基线')
  if(data.protocolInput.kind==='guardian')ensure(decisionsKnown(data.protocol),'原始金库回执待核')
  return data
}

function decisionsKnown(p){
  return p.rows.every(r=>r.chain==='失败'||r.proof.event&&
    (r.proof.event!=='PaymentExecuted'||r.result==='成功'))
}

export async function configure(db,id,enable){
  ensure(uuid(id)&&typeof enable==='boolean')
  const order=await one(db,'SELECT digest,payment FROM orders WHERE id=$1',[id])
  ensure(order&&(!enable||['paid','due'].includes(order.payment)),'需要有效的已购报告')
  const s=await lockSeries(db,order.digest,true)
  ensure(!s.revoked,'报告已撤销')
  if(enable){
    const {digest}=await one(db,'SELECT digest FROM report_versions WHERE root=$1 AND edition=$2',[s.root,s.edition])
    const {protocol:p}=await baseline(db,digest)
    await db.query(`INSERT INTO report_monitors AS m(root,protocol,head,height) VALUES($1,$2,$3,$4)
      ON CONFLICT(root) DO UPDATE SET enabled=true,due=now(),behind=true,failures=0,last_error=NULL,
        head=excluded.head,height=CASE WHEN m.head=excluded.head THEN m.height ELSE excluded.height END,
        block_hash=CASE WHEN m.head=excluded.head THEN m.block_hash END,checked=NULL,lease=NULL,deadline=NULL
        WHERE NOT m.enabled`,[s.root,p.name,digest,p.throughHeight])
  }else{
    await db.query('UPDATE report_monitors SET enabled=false,lease=NULL,deadline=NULL WHERE root=$1',[s.root])
  }
  await audit(db,id,'operator',enable?'monitor-enabled':'monitor-paused',{edition:s.edition})
  return {enabled:enable,edition:s.edition}
}

export async function claim(db){
  return one(db,`WITH ready AS (
    SELECT m.root FROM report_monitors m JOIN report_series s USING(root)
    WHERE m.enabled AND NOT s.revoked AND m.due<=now() AND (deadline IS NULL OR deadline<=now())
      AND ${purchasers}
    ORDER BY due,m.root FOR UPDATE OF m SKIP LOCKED LIMIT 1)
    UPDATE report_monitors m SET lease=$1,deadline=now()+interval '5 minutes'
    FROM ready WHERE ready.root=m.root RETURNING m.*`,[randomUUID()])
}

function changes(previous,p){
  ensure(!p.partial&&p.name===previous.name&&p.subject===previous.subject,'监测范围或覆盖异常')
  const entries=x=>[...x.rows.map(r=>['row',r.key,r.height,r.txHash,r.result,r.proof.blockHash??null]),
    ...x.timeline.map(t=>['auth',t.txHash,t.height,t.action,t.actor??null])]
  const after=entries(p)
  const seen=new Map(after.map(e=>[JSON.stringify(e),e]))
  for(const e of entries(previous))ensure(seen.delete(JSON.stringify(e)),'原记录缺失或发生变化')
  const added=[...seen.values()]
  ensure(added.every(e=>e[2]>previous.throughHeight&&e[2]<=p.throughHeight),'历史索引出现补录，需人工核对')
  if(!added.length)ensure(isDeepStrictEqual(p.score,previous.score),'评分变化需要复核')
  return added
}

export function evaluateScan(data,job,scan){
  const {input,height,hash,behind}=scan
  ensure(Number.isSafeInteger(height)&&height>=job.height&&/^(0x)?[0-9a-f]{64}$/.test(hash)&&
    typeof behind==='boolean'&&(input||job.protocol==='ME Guardian'),'读数不完整')
  const result={height,hash,behind,auditFrom:scan.auditFrom}
  if(!input)return result
  const c=collection(input),p=c.protocol
  ensure(p.throughHeight<=height&&(input.kind==='guardian'||p.throughHeight===height),'监测截止高度不符')
  if(input.kind==='guardian')ensure(decisionsKnown(p),'金库回执待核')
  const added=changes(data.protocol,p)
  if(!added.length)return result
  const {successes,denied}=p.outcomes
  const auth=added.some(e=>e[0]==='auth')?'付款授权已撤销。':''
  const actions=p.rows.filter(r=>r.height>data.protocol.throughHeight).map(r=>r.action)
  const summary=input.kind==='guardian'?`${auth}累计付款 ${successes} 笔，拦截 ${denied} 笔`:
    (actions.length===1?actions[0]+'。':'')+'已根据最新记录重新评估'
  result.observation={protocol:p.name,fromHeight:Math.min(job.height+1,...added.map(e=>e[2])),
    throughHeight:height,added:added.length,summary}
  return result
}

export async function prepare(data,job,scan,printer,view){
  const result=evaluateScan(data,job,scan)
  if(result.observation)result.pair=await demoPair(collection(scan.input),{view},printer)
  return result
}

export async function commit(db,merchant,job,result){
  const s=await lockSeries(db,job.head,true)
  ensure(!s.revoked&&s.requested===s.edition,'版本已变化')
  const order=await one(db,`SELECT o.quote FROM orders o JOIN report_versions v USING(digest)
    WHERE v.root=$1 AND o.payment IN ('paid','due') LIMIT 1 FOR SHARE OF o`,[job.root])
  ensure(order,'监测授权已失效')
  authenticateEnvelope('quote',order.quote,merchant.signer.address)
  const args=[job.root,job.lease]
  const owned=await one(db,`SELECT 1 FROM report_monitors m WHERE root=$1 AND lease=$2
    AND enabled AND deadline>clock_timestamp() AND ${purchasers} FOR UPDATE`,args)
  ensure(owned,'监测任务已失效')
  const {height,hash,behind,pair,observation}=result
  const proof=pair&&await publishChange(db,merchant,{expected:job.head,kind:'refresh',
    pair,observation,reason:'链上行为变化'})
  const update=await db.query(`UPDATE report_monitors SET height=$3,block_hash=$4,behind=$5,audit_from=$7,
    checked=clock_timestamp(),head=coalesce($6,head),changed=CASE WHEN $6::text IS NULL THEN changed ELSE clock_timestamp() END,
    failures=0,last_error=NULL,due=clock_timestamp()+CASE WHEN $5 THEN interval '1 second' ELSE interval '60 seconds' END,
    lease=NULL,deadline=NULL WHERE root=$1 AND lease=$2 AND deadline>clock_timestamp()`,
    [...args,height,hash,behind,proof?.value.latest.htmlSha256??null,result.auditFrom??null])
  ensure(update.rowCount===1,'监测租约到期')
  return {height,behind,change:proof?.value.id??null}
}

export async function tick(store,merchant,scan,{printer,lang}={}){
  const job=await store.transaction(claim)
  if(!job)return null
  try{
    const data=await baseline(store.pool,job.head)
    const initial=await one(store.pool,'SELECT facts FROM report_versions WHERE digest=$1',[job.root])
    const cursor=job.block_hash?{height:job.height,hash:job.block_hash,
      first:initial.facts.height+1,auditFrom:job.audit_from}:null
    const signal=AbortSignal.timeout(180000)
    const batch=await scan(data,cursor,{signal})
    signal.throwIfAborted()
    const view=lang?{lang,pdfFile:data.protocolInput.kind+'.pdf'}:undefined
    const result=await prepare(data,job,batch,printer,view)
    return await store.transaction(db=>commit(db,merchant,job,result))
  }catch(e){
    const code=/Checkpoint changed|Original block changed|Missing historical|历史索引/.test(e.message)?
      'checkpoint-conflict':'scan-failed'
    await store.pool.query(`UPDATE report_monitors SET failures=failures+1,last_error=$3,
      lease=NULL,deadline=NULL,due=clock_timestamp()+(least(300,5*power(2,least(failures,6)))+random()*3)*interval '1 second'
      WHERE root=$1 AND lease=$2`,[job.root,job.lease,code])
    throw e
  }
}
