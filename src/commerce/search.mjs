import {randomUUID} from 'node:crypto'
import {one} from './db.mjs'
import {ensure,uuid,sha} from './proof.mjs'
import {stock} from './versions.mjs'
import {validateAddress} from '../../scripts/collect-subject.mjs'
import {snapshot} from '../../scripts/protocol/samples.mjs'
import {accounts,payments,rillo} from '../passport/protocol/config.mjs'
import {collection} from '../passport/protocol/index.mjs'
import {demoPair} from '../../scripts/delivery/pair.mjs'

const titles={rillo:'Rillo Address Activity Report',guardian:'ME Guardian Report'}
export function selection(body){
  const {sku,sample,address,hashes}=body
  ensure(Object.keys(body).length===2&&['rillo','guardian'].includes(sku),'Choose one report and one input.')
  if(sample!==undefined){
    ensure(typeof sample==='string'&&(sku==='guardian'?sample==='guardian':Object.hasOwn(accounts,sample)),
      'Unknown example.')
    return {sku,sample}
  }
  if(sku==='rillo'){
    ensure(typeof address==='string','Enter a Meta Earth address.')
    try{validateAddress(address)}catch{ensure(false,'Check the Meta Earth address and checksum.')}
    return {sku,address}
  }
  ensure(Array.isArray(hashes)&&hashes.length>0&&hashes.length<=20&&
    hashes.every(h=>typeof h==='string'&&/^0x[a-fA-F0-9]{64}$/.test(h)),'Enter 1 to 20 transaction hashes.')
  const list=hashes.map(h=>h.toLowerCase()).sort()
  ensure(new Set(list).size===list.length,'Remove duplicate transactions.')
  return {sku,hashes:list}
}

export function matchScope(input,report){
  const {sku,address,sample,hashes}=input
  const {subject,rows,partial,cutoff}=report.protocol
  ensure(report.protocolInput.kind===sku&&!partial&&rows.length&&Number.isFinite(Date.parse(cutoff)),
    'No complete report is available for this selection.',422)
  if(sku==='rillo'){
    ensure(subject===(address??accounts[sample]),'Address does not match.',422)
    ensure(rows.some(row=>row.contract===rillo&&row.actor===subject),
      'No Rillo calls found for this address. No order was created.',422)
    return {subject}
  }
  const requests=rows.map(r=>r.txHash.toLowerCase()).sort()
  ensure(JSON.stringify(requests)===JSON.stringify(hashes??[...payments].sort()),'Request list does not match.',422)
  return {subject,hashes:requests}
}

// No pool connection is held during RPC or Chrome. Each process bounds expensive
// work locally. Database constraints arbitrate between replicas and survive restart.
export function searches({read=snapshot,issue=demoPair}={}){
  const pending=new Map()
  return async function search(run,body){
    const input=selection(body),{sku,sample,address,hashes}=input
    const key=sha(JSON.stringify(input))
    const cached=async(db,g)=>one(db,`SELECT summary FROM report_searches
      WHERE grant_id=$1 AND selection=$2 AND expires>now()`,[g.id,key])
    const {id,prior}=await run(['buyer'],async(db,g)=>{
      const prior=await cached(db,g)
      if(!prior){
        ensure(await one(db,'SELECT 1 FROM catalog WHERE org=$1 AND sku=$2',[g.org,sku]),
          'This report is unavailable for this institution.',404)
        const count=await one(db,'SELECT count(*) n FROM report_searches WHERE grant_id=$1 AND expires>now()',[g.id])
        ensure(+count.n<10,'Too many active searches. Wait for a search to expire.',429)
      }
      return {id:g.id,prior}
    })
    if(prior)return prior.summary
    const job=id+key
    if(pending.has(job)){
      await pending.get(job)
      const row=await run(['buyer'],cached)
      ensure(row,'This search has already been quoted. Check your orders.',409)
      return row.summary
    }
    ensure(pending.size<2,'Report preparation is busy. Please retry.',429)
    async function prepare(){
      const source=sample?'sample':'live'
      let report
      const signal=AbortSignal.timeout(105000)
      try{
        report=collection(await read(sample??(sku==='guardian'?'guardian':'agent'),{address,hashes,live:!sample,signal}))
      }catch{
        ensure(!signal.aborted,'Testnet lookup timed out. Retry this search.',503)
        ensure(false,'Unable to verify this selection. Check the protocol, address or requests and retry.',422)
      }
      ensure(!signal.aborted,'Testnet lookup timed out. Retry this search.',503)
      const scope=matchScope(input,report)
      const {html,pdf,trust}=await issue(report,{view:{lang:'en',pdfFile:sku+'.pdf'}})
      ensure(trust.subject===scope.subject&&html.length<=16000000&&pdf.length<=16000000,'Invalid report package.',422)
      return run(['buyer'],async(db,g)=>{
        ensure(g.id===id,'Sign in again.',401)
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id])
        await db.query('DELETE FROM report_searches WHERE grant_id=$1 AND expires<=now()',[id])
        const other=await cached(db,g)
        if(other)return other.summary
        const count=await one(db,'SELECT count(*) AS n FROM report_searches WHERE grant_id=$1',[id])
        ensure(+count.n<10,'Too many active searches. Use an existing search or wait for it to expire.',429)
        const price=await one(db,'SELECT amount FROM catalog WHERE org=$1 AND sku=$2',[g.org,sku])
        ensure(price,'This report is unavailable for this institution.',404)
        const summary={searchId:randomUUID(),sku,...scope,source,...(sample?{sample}:{}),
          records:report.protocol.rows.length,asOf:report.protocol.cutoff,height:report.protocol.throughHeight,
          amount:price.amount,expiresAt:new Date(Math.min(+g.expires,Date.now()+300000)).toISOString()}
        await db.query(`INSERT INTO report_searches
          (id,org,grant_id,sku,selection,summary,amount,expires,html,pdf,trust)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [summary.searchId,g.org,id,sku,key,summary,price.amount,summary.expiresAt,html,pdf,trust])
        return summary
      })
    }
    pending.set(job,prepare())
    try{return await pending.get(job)}finally{pending.delete(job)}
  }
}

// Consuming a search and writing its signed offer share one transaction.
// A competing request either recovers its own order or gets a conflict.
export async function reserve(db,g,sku,id){
  ensure(uuid(id),'Invalid search ID.')
  const row=await one(db,`DELETE FROM report_searches WHERE id=$1 AND org=$2 AND grant_id=$3
    AND sku=$4 AND expires>now() RETURNING *`,[id,g.org,g.id,sku])
  if(!row)return
  const digest=await stock(db,row)
  const p=await one(db,`SELECT trust,expires FROM artifacts WHERE digest=$1 AND NOT blocked
    AND expires>now()+interval '5 minutes' FOR SHARE`,[digest])
  ensure(p&&p.trust.subject===row.summary.subject,'Report is no longer available.',409)
  return {...p,title:titles[sku],amount:row.amount,digest,search:row.summary}
}
