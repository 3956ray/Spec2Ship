import {randomUUID} from 'node:crypto'
import {mkdir,readdir,writeFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {authenticateEnvelope,ensure,verifyDelivery,uuid} from '../../src/commerce/proof.mjs'
import {verifyStatus} from '../../src/commerce/status.mjs'

async function get({origin,buyer},url,ms=10000){
  ensure(buyer.origin ? buyer.origin===origin && /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin)
    : /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  const response=await fetch(origin+url,{headers:{Authorization:'Bearer '+buyer.token},
    signal:AbortSignal.timeout(ms),redirect:'error',cache:'no-store'})
  if(!response.ok)throw Error('HTTP '+response.status)
  return response
}

// Append-only version markers survive restarts without replacing a newer concurrent marker.
async function remember(dir,v,notification=false){
  ensure(/^[0-9a-f]{64}$/.test(v.root)&&Number.isSafeInteger(v.seq)&&v.seq>0)
  const path=join(dir,v.root)
  await mkdir(path,{recursive:true,mode:0o700})
  const name=v.seq+(v.state==='revoked'||v.kind==='revoked'?'-revoked':'')
  await writeFile(join(path,name),'',{mode:0o600,flag:'wx',flush:true}).catch(e=>{if(e.code!=='EEXIST')throw e})
  if(notification)return
  for(const file of await readdir(path)){
    if(!/^\d+(-revoked)?$/.test(file))continue
    ensure(Number(file.split('-')[0])<=v.seq&&(!file.endsWith('-revoked')||v.state==='revoked'),
      '报告状态版本回退',409)
  }
}
export async function current(ctx,offer,delivery){
  const {pin,buyer,history}=ctx
  const q=authenticateEnvelope('quote',offer,pin)
  ensure(q.org===buyer.org&&uuid(q.id),'机构或订单不一致')
  const nonce=randomUUID()
  const params=new URLSearchParams({nonce})
  if(delivery?.value.trust)params.set('edition',delivery.value.edition)
  const envelope=await (await get(ctx,'/v2/status/'+q.id+'?'+params)).json()
  const v=verifyStatus(envelope,{offer,delivery,pin,nonce})
  if(history)await remember(history,v)
  return envelope
}
export async function corrected(ctx,post,offer,persist){
  const {orderId,includedEdition}= (await current(ctx,offer)).value
  ensure(includedEdition,'此单没有可取的免费更正版',409)
  const url='/orders/'+orderId+'/'
  const {data}=await post(url+'replacement',{edition:includedEdition})
  const check=await verifyDelivery(data,offer,ctx.pin)
  const live=await current(ctx,offer,data.manifest.delivery)
  ensure(live.value.edition===includedEdition&&!live.value.includedEdition&&
    ['active','superseded'].includes(live.value.state),'版本已变化，请重新核对状态',409)
  await persist(data)
  await post(url+'ack',{receiptDigest:check.receiptDigest})
  return live
}
export async function inbox(ctx){
  const {items,more}=await (await get(ctx,'/api/commerce/alerts')).json()
  for(const item of items){
    const value=authenticateEnvelope('report change',item.proof,ctx.pin)
    for(const key of ['id','kind','edition','scoreChanged','previousScore','score','reason','createdAt','observation'])
      ensure(isDeepStrictEqual(value[key],item[key]),'变更通知与签名不一致',409)
    if(ctx.history)await remember(ctx.history,value,true)
  }
  return {items,more}
}
export async function watch(ctx,emit,{signal}={}){
  // Pull on connect and invalidation. Reconnect periodically even if a proxy buffers SSE.
  // Notifications are not acknowledged until the consumer explicitly requests it.
  for(;;){
    if(signal?.aborted)return
    try{
      await emit(await inbox(ctx))
      if(signal?.aborted)return
      const stream=await get(ctx,'/api/commerce/watch',60000)
      let pending=''
      for await(const chunk of stream.body){
        pending+=Buffer.from(chunk).toString()
        let end
        while((end=pending.indexOf('\n\n'))!==-1){
          if(pending.slice(0,end).startsWith('event: change'))await emit(await inbox(ctx))
          if(signal?.aborted)return
          pending=pending.slice(end+2)
        }
        ensure(pending.length<4096)
      }
    }catch(e){
      if(e.name!=='TimeoutError'&&!(e instanceof TypeError)&&!/^HTTP (429|5\d\d)$/.test(e.message))throw e
    }
    await wait(3000)
  }
}
