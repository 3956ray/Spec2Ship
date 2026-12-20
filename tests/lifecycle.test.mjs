import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {lab,sample} from './lifecycle-fixture.mjs'
import {current,inbox,corrected} from '../scripts/commerce/monitor.mjs'
import {client} from '../scripts/commerce/buyer.mjs'
import {verifyStatus} from '../src/commerce/status.mjs'
import {verifyDelivery,sha,asset,network} from '../src/commerce/proof.mjs'
import {one} from '../src/commerce/db.mjs'
import {record,voidInvoice} from '../src/commerce/ledger.mjs'
import {publishProduct} from '../src/commerce/orders.mjs'

const integration=process.env.RP_COMMERCE_TEST==='1'?test:test.skip
const edition=p=>p.trust.htmlSha256
const request=(edition,rail='invoice')=>({edition,rail,requestId:randomUUID()})
const count=async f=>Number((await one(f.a.pool,'SELECT count(*) n FROM ledger')).n)

integration('P22 original signed sale, challenge, clocks, signature, order binding, no rollback',async t=>{
  const f=await lab(t)
  const {ctx,original,post,path}=f
  const ans=await current(ctx,original)
  const opts={pin:ctx.pin,offer:original,nonce:ans.value.nonce}
  const live=verifyStatus(ans,opts)
  assert.equal(live.state,'active')
  assert.equal(live.score.points,88.2)
  assert.equal(live.originalAvailable,true)
  assert.equal(Date.parse(live.validThrough)-Date.parse(live.asOf),30000)
  for(const change of [{nonce:randomUUID()},{now:Date.parse(live.validThrough)},{now:Date.parse(live.asOf)-9000},
    {prior:{...live,seq:3}},{prior:{...live,state:'revoked'}},{pin:f.merchant.payTo}])
    assert.throws(()=>verifyStatus(ans,{...opts,...change}))
  const second=await f.offer()
  assert.throws(()=>verifyStatus(ans,{...opts,offer:second}))
  assert.throws(()=>verifyStatus({...ans,value:{...live,reason:'edited'}},opts))
  const response=await post(path+'report-status',{nonce:randomUUID()})
  assert.match(response.headers.get('cache-control'),/no-store/)
  await assert.rejects(post(path+'report-status',{nonce:'bad'}),/400/)
  await assert.rejects(current(ctx,second),/409/)
  for(const [who,code] of [[f.reader,200],[f.finance,403],[f.other,404]]){
    const url='/v2/status/'+f.id+'?nonce='+randomUUID()
    assert.equal((await f.request(url,who)).status,code)
  }
  await f.b.pool.query('UPDATE grants SET revoked=true WHERE id=$1',[f.buyer.id])
  await assert.rejects(current(ctx,original),/401/)
})

integration('P22 expired reports still answer. P21 inventory adoption preserves original trust',async t=>{
  const f=await lab(t)
  const previous=f.original.value.trust
  await f.a.transaction(async db=>{
    await db.query('DELETE FROM report_versions')
    await db.query('DELETE FROM report_series')
  })
  await f.b.migrate()
  await f.a.migrate()
  const state=await current(f.ctx,f.original)
  assert.deepEqual(state.value.trust,previous)
  await f.b.pool.query("UPDATE artifacts SET expires=now()-interval '1 second'")
  assert.equal((await current(f.ctx,f.original)).value.state,'expired')
  await assert.rejects(f.post(f.path+'pickup'),/409/)
})

integration('P23 atomic free correction, switched signer, original preserved, scoped ACK and independent receipt',async t=>{
  const f=await lab(t)
  const {ctx,original,post,path}=f
  const first=(await post(path+'pickup')).data
  await post(path+'ack',{receiptDigest:first.manifest.receiptDigest})
  const fixed=await sample({error:true})
  const race=await Promise.allSettled([1,2].map(()=>f.change('correction',f.root,fixed)))
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  const {value:s}=await current(ctx,original)
  assert.deepEqual([s.state,s.originalAvailable,s.includedEdition,s.canPurchase,s.score.points,s.latestScore.points],
    ['superseded',false,2,false,88.2,86.3])
  await assert.rejects(post(path+'pickup'),/409/)
  await assert.rejects(post(path+'ack',{receiptDigest:fixed.trust.receiptDigest}),/409/)
  await assert.rejects(post(path+'replacement',{edition:3}),/409/)
  let pack
  const correctedLive=await corrected(ctx,post,original,async p=>{pack=p})
  assert.equal(correctedLive.value.state,'active')
  assert.equal(correctedLive.value.edition,2)
  assert.equal((await verifyDelivery(first,original,ctx.pin)).currentStatus,'unverified')
  assert.equal((await verifyDelivery(pack,original,ctx.pin)).receiptDigest,fixed.trust.receiptDigest)
  await assert.rejects(verifyDelivery({...pack,html:first.html},original,ctx.pin))
  await assert.rejects(client(f.origin,f.reader)(path+'ack',{receiptDigest:fixed.trust.receiptDigest}),/409/)
  await post(path+'ack',{receiptDigest:fixed.trust.receiptDigest})
  assert.equal((await one(f.a.pool,"SELECT count(*) n FROM audit WHERE event='acknowledged'")).n,'2')
  assert.equal(await count(f),1)
  await assert.rejects(f.run(db=>voidInvoice(db,f.org,f.id)),{status:409})
})

integration('P23 mismatched observation, inventory reuse, bad pair, stale head and competing sale rejected',async t=>{
  const f=await lab(t)
  const old=await f.offer(),oldMachine=await f.offer('x402')
  await f.accept(oldMachine.value.id)
  const next=await sample({delta:2}),guardian=await sample({guardian:true})
  for(const [kind,pair] of [['refresh',await sample()],['correction',next],['refresh',guardian],
    ['correction',f.pair],['refresh',{...next,pdf:Buffer.from('bad')}]]){
    await assert.rejects(f.change(kind,f.root,pair))
  }
  assert.equal((await one(f.a.pool,'SELECT count(*) n FROM report_events')).n,'0')
  await f.change('refresh',f.root,next)
  await assert.rejects(f.accept(old.value.id),{status:409})
  await assert.rejects(f.post('/orders/'+oldMachine.value.id+'/pay'),/409/)
  await assert.rejects(f.change('refresh',edition(next),await sample({delta:1})),{status:409})
  await assert.rejects(f.change('revoked',f.root),{status:409})
  const archive=(await f.post(f.path+'pickup')).data
  assert.equal(sha(Buffer.from(archive.html,'base64')),f.root)
  await assert.rejects(f.run(db=>publishProduct(db,{...f.pair,org:f.org,title:'test',amount:'10000',sku:'rillo'})),{status:409})
})

integration('P23/P24 a later correction never unlocks an unpaid snapshot. No automatic or duplicate invoice',async t=>{
  const f=await lab(t)
  const fixed=await sample({error:true}),next=await sample({delta:1}),fixedNew=await sample({error:true,delta:1})
  await f.change('correction',f.root,fixed)
  await f.change('refresh',edition(fixed),next)
  await f.change('correction',edition(next),fixedNew)
  const v=(await current(f.ctx,f.original)).value
  assert.deepEqual([v.includedEdition,v.canPurchase,v.latestEdition,v.latestAmount],[2,true,4,'10000'])
  const replacement=await corrected(f.ctx,f.post,f.original,async()=>{})
  assert.equal(replacement.value.state,'superseded')
  await assert.rejects(f.post(f.path+'replacement',{edition:4}),/409/)
  const renew=data=>f.post(f.path+'renew',data)
  await assert.rejects(renew(request(3)),/409/)
  await assert.rejects(client(f.origin,f.reader)(f.path+'renew',request(4)),/403/)
  const req=request(4)
  const quotes=await Promise.all([req,req,request(4)].map(renew))
  const [oneQuote,retry,other]=quotes.map(r=>r.data.order)
  assert.equal(oneQuote.id,retry.id)
  assert.equal(oneQuote.status,'quoted')
  assert.equal(await count(f),1)
  const results=await Promise.allSettled([oneQuote.id,other.id].map(f.accept))
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(await count(f),2)
  const updated=(await current(f.ctx,f.original)).value
  assert.equal(updated.canPurchase,false)
  assert.ok([oneQuote.id,other.id].includes(updated.ownedOrderId))
  await assert.rejects(renew(request(4)),/409/)
  assert.equal((await f.post('/orders/'+updated.ownedOrderId+'/pickup')).data.manifest.receiptDigest,fixedNew.trust.receiptDigest)
})

integration('P23 terminal withdrawal blocks every version, unpaid orders and future imports',async t=>{
  const f=await lab(t)
  const updated=await sample()
  await f.change('correction',f.root,updated)
  const offer=await f.offer()
  const before=(await f.post(f.path+'replacement',{edition:2})).data
  await f.change('revoked',edition(updated),undefined,'数据来源撤回')
  assert.equal((await f.post('/orders/'+offer.value.id+'/status')).data.order.status,'expired')
  for(const delivery of [undefined,before.manifest.delivery]){
    const live=(await current(f.ctx,f.original,delivery)).value
    assert.deepEqual([live.state,live.seq,live.reason,live.includedEdition,live.canPurchase],['revoked',3,'数据来源撤回',null,false])
  }
  await assert.rejects(f.accept(offer.value.id))
  await assert.rejects(f.post(f.path+'replacement',{edition:2}),/409/)
  await assert.rejects(f.post(f.path+'ack',{receiptDigest:updated.trust.receiptDigest}),/409/)
  await assert.rejects(f.offer())
  await assert.rejects(f.change('refresh',edition(updated),await sample({delta:2})))
  assert.equal(await count(f),1)
})

integration('P24 SSE from another pool, durable replay, per-grant read receipts, no finance or cross-tenant access',async t=>{
  const f=await lab(t)
  const url='/api/commerce/watch'
  const stream=await f.request(url)
  const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader()
  const signal=async()=>{
    let message=''
    while(!message.includes('event: change')){
      const {done,value}=await reader.read()
      assert.equal(done,false)
      message+=value
    }
    assert.ok(!message.includes(f.id)&&!message.includes(f.org))
  }
  await signal()
  const next=await sample({error:true,delta:1})
  const event=await f.change('refresh',f.root,next)
  await signal()
  await reader.cancel()
  await f.change('revoked',edition(next))
  const result=await inbox(f.ctx)
  assert.deepEqual(result.items.map(i=>i.kind),['refresh','revoked'])
  assert.equal(result.items[0].id,event.value.id)
  assert.equal(result.items[0].scoreChanged,true)
  const route='/alerts/'+event.value.id+'/ack'
  for(const who of [f.finance,f.other]){
    if(who===f.finance){
      assert.equal((await f.request(url,who)).status,403)
      await assert.rejects(inbox({...f.ctx,buyer:who}),/403/)
    }else assert.equal((await inbox({...f.ctx,buyer:who})).items.length,0)
    await assert.rejects(client(f.origin,who)(route))
  }
  await Promise.all([f.post(route),f.post(route)])
  assert.equal((await inbox(f.ctx)).items.length,1)
  assert.equal((await inbox({...f.ctx,buyer:f.reader})).items.length,2)
  assert.equal((await one(f.a.pool,'SELECT count(*) n FROM alert_reads')).n,'1')
  const again=await f.request(url)
  const lines=again.body.getReader()
  await lines.read()
  await f.b.pool.query("UPDATE grants SET revoked=true WHERE id=$1",[f.buyer.id])
  while(!(await lines.read()).done){}
  await assert.rejects(inbox(f.ctx),/401/)
})

integration('P24 refund stops future access to status, correction and notifications',async t=>{
  const f=await lab(t)
  const tx={network,asset,from:f.original.value.payer,to:f.original.value.payTo,amount:'10000',direction:'in',
    orderId:f.id,transaction:'0x'+'1'.repeat(64),logIndex:0}
  await f.run(db=>record(db,f.org,tx))
  const fix=await sample()
  await f.change('correction',f.root,fix)
  assert.equal((await inbox(f.ctx)).items.length,1)
  await f.run(db=>record(db,f.org,{...tx,original:tx.transaction,direction:'refund',from:tx.to,to:tx.from,transaction:'0x'+'2'.repeat(64)}))
  assert.equal((await inbox(f.ctx)).items.length,0)
  await assert.rejects(current(f.ctx,f.original),/409/)
  await assert.rejects(f.post(f.path+'replacement',{edition:2}),/409/)
})

integration('P23 the last Guardian request is not interchangeable with the full selected set at the same height',async t=>{
  const f=await lab(t,{guardian:true})
  const partial=await sample({guardian:true,lastOnly:true})
  await assert.rejects(f.change('correction',f.root,partial),/付款请求范围/)
  assert.equal((await current(f.ctx,f.original)).value.state,'active')
  const full=await sample({guardian:true})
  await f.change('correction',f.root,full)
  const v=(await current(f.ctx,f.original)).value
  assert.deepEqual(v.latestScore,{points:null,grade:null})
  assert.equal(v.includedEdition,2)
})

integration('P24 pending settlement holds the entitlement across a correction and is recoverable after finality',async t=>{
  const f=await lab(t)
  const next=await sample({delta:1})
  await f.change('refresh',f.root,next)
  const buy=await f.post(f.path+'renew',request(2,'x402'))
  const id=buy.data.order.id
  await f.accept(id)
  const accepted=(await current(f.ctx,f.original)).value
  assert.equal(accepted.processingOrderId,id)
  assert.equal(accepted.canPurchase,false)
  await f.b.pool.query("UPDATE orders SET payment='pending' WHERE id=$1",[id])
  const corrected=await sample({delta:1,error:true})
  await f.change('correction',edition(next),corrected)
  const pending=(await current(f.ctx,f.original)).value
  assert.deepEqual([pending.processingOrderId,pending.canPurchase,pending.ownedOrderId],[id,false,null])
  await assert.rejects(f.post(f.path+'renew',request(3)),/409/)
  const generic=await f.offer()
  await assert.rejects(f.accept(generic.value.id),/已有采购订单/)
  assert.equal(await count(f),1)
  const q=buy.data.quote.value
  const tx={network,asset,from:q.payer,to:q.payTo,amount:q.amount,direction:'in',
    orderId:id,transaction:'0x'+'3'.repeat(64),logIndex:0}
  await f.run(db=>record(db,f.org,tx,'x402'))
  assert.equal((await current(f.ctx,f.original)).value.ownedOrderId,id)
  assert.equal((await current(f.ctx,buy.data.quote)).value.includedEdition,3)
  assert.equal((await f.post('/orders/'+id+'/replacement',{edition:3})).data.manifest.receiptDigest,corrected.trust.receiptDigest)
  assert.equal(await count(f),2)
})
