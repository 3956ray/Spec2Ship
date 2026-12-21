
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {Wallet,hexlify,randomBytes,ZeroHash} from 'ethers'
import {demoPair} from '../scripts/delivery/pair.mjs'
import {collection} from '../src/passport/protocol/index.mjs'
import {snapshot} from '../scripts/protocol/samples.mjs'
import {connect,one} from '../src/commerce/db.mjs'
import {principal,allow,redeem,ticket} from '../src/commerce/access.mjs'
import {verifyDelivery,network,asset} from '../src/commerce/proof.mjs'
import {publishProduct,quote,lookup,decide,pickup,acknowledge} from '../src/commerce/orders.mjs'
import {record,allocate,voidInvoice,statement} from '../src/commerce/ledger.mjs'
import {challenge,pay,work,reconcile} from '../src/commerce/x402.mjs'
import {commerceApi} from '../web/commerce-api.mjs'
import {approvePayment,purchase,client} from '../scripts/commerce/buyer.mjs'
import {searches} from '../src/commerce/search.mjs'
import {treasury} from '../scripts/commerce/treasury.mjs'

const active=process.env.RP_COMMERCE_TEST==='1'
const integration=active?test:test.skip
const schema='rp25_test_'+randomUUID().replaceAll('-','')
const a=connect({schema}),b=connect({schema})
const payer=Wallet.createRandom(),merchant={signer:Wallet.createRandom(),payTo:Wallet.createRandom().address}
const origin='http://127.0.0.1:4850'
const hash=()=>hexlify(randomBytes(32))
let pair
before(async()=>{
  if(!active)return
  await Promise.all([a.migrate(),b.migrate()])
  pair=await demoPair(collection(await snapshot('agent')),{},async()=>Buffer.from('%PDF-test fixture'))
})
after(async()=>{
  if(!active)return
  await b.close()
  try{
    assert.match(schema,/^rp25_test_[0-9a-f]{32}$/)
    await a.pool.query('DROP SCHEMA '+schema+' CASCADE')
  }finally{await a.close()}
})
async function fixture(options={}){
  const org=randomUUID()
  const grant=role=>a.transaction(db=>allow(db,org,role,payer.address,options))
  const buyer=await grant('buyer')
  const publish=(source=pair)=>a.transaction(db=>publishProduct(db,{org,sku:'rillo',title:'借款',amount:'10000',...source}))
  await publish()
  const run=(fn,store=a,token=buyer.token)=>store.transaction(async db=>fn(db,await principal(db,token)))
  const offer=(rail='invoice',id=randomUUID(),store=a)=>run((db,g)=>quote(db,g,{caseId:'A',requestId:id,sku:'rillo',rail},merchant),store)
  const accept=(id,store=a)=>run((db,g)=>decide(db,g,id,'accept',merchant),store)
  const get=(id,token=buyer.token)=>run((db,g)=>pickup(db,g,id,merchant),b,token)
  const accepted=async rail=>{
    const {quote}=await offer(rail)
    await accept(quote.value.id)
    return quote
  }
  const post=p=>a.transaction(db=>record(db,org,p))
  return {org,buyer,grant,run,offer,accept,accepted,get,publish,post}
}
const incoming=orderId=>({direction:'in',amount:'10000',from:payer.address,to:merchant.payTo,asset,network,
  ...(orderId?{orderId}:{}),transaction:hash(),logIndex:0})

integration('P18 two DB pools, 100 concurrent retries, one quote and one invoice, conflict rejected',async()=>{
  const f=await fixture()
  const all=await Promise.all(Array.from({length:100},(_,i)=>f.offer('invoice','request',i%2?a:b)))
  const id=all[0].order.id
  assert.equal(new Set(all.map(v=>v.order.id)).size,1)
  await assert.rejects(f.offer('direct','request'),{status:409})
  await Promise.all(Array.from({length:12},(_,i)=>f.accept(id,i%2?a:b)))
  const r=await one(a.pool,'SELECT count(*) AS n FROM ledger WHERE order_id=$1',[id])
  assert.equal(r.n,'1')
  const other=await fixture()
  assert.notEqual((await other.offer('invoice','request')).order.id,id)
  await assert.rejects(other.get(id),{status:404})
})
integration('P18 per-order, daily and open balance limits, expiry, cancel, one-time login and revocation',async()=>{
  for(const options of [{credit:'10000'},{daily:'10000'}]){
    const f=await fixture(options)
    const {order:l}=await f.offer(),{order:r}=await f.offer()
    const result=await Promise.allSettled([f.accept(l.id),f.accept(r.id,b)])
    assert.equal(result.filter(v=>v.status==='fulfilled').length,1)
    assert.equal(result.find(v=>v.status==='rejected').reason.status,409)
  }
  const f=await fixture({ceiling:'9999'})
  const {order}=await f.offer()
  await assert.rejects(f.accept(order.id),{status:403})
  await f.run((db,g)=>decide(db,g,order.id,'cancel',merchant))
  await assert.rejects(f.accept(order.id),{status:409})
  const late=await f.offer()
  await a.pool.query("UPDATE orders SET expires=now()-interval '1 minute' WHERE id=$1",[late.order.id])
  await assert.rejects(f.accept(late.order.id),{status:409})
  const once=await a.transaction(db=>ticket(db,f.buyer.token))
  const token=await b.transaction(db=>redeem(db,once))
  await assert.rejects(a.transaction(db=>redeem(db,once)),{status:401})
  await a.pool.query('UPDATE grants SET revoked=true WHERE id=$1',[f.buyer.id])
  await assert.rejects(principal(b.pool,token),{status:401})
  await assert.rejects(f.offer(),{status:401})
})
integration('P19 same-amount reversed postings, duplicate and cross-order assignment, refund and wrong asset',async()=>{
  const f=await fixture()
  const first=(await f.accepted('direct')).value.id,second=(await f.accepted('direct')).value.id
  const x=incoming(first),y=incoming(second)
  await assert.rejects(f.get(first),{status:409})
  for(const change of [{amount:'9999'},{amount:'10001'},{network:'eip155:1'},{from:merchant.payTo},{to:payer.address},{asset:merchant.payTo}]){
    assert.equal((await f.post({...incoming(first),...change})).kind,'suspense')
  }
  assert.equal((await f.post(y)).kind,'settlement')
  assert.equal((await f.post(y)).kind,'duplicate')
  await assert.rejects(f.post({...y,orderId:first}),{status:409})
  await assert.rejects(f.get(first))
  assert.equal((await f.post(x)).kind,'settlement')
  assert.equal((await f.post(incoming(first))).kind,'suspense')
  const refund={...incoming(first),direction:'refund',from:merchant.payTo,to:payer.address,original:x.transaction}
  assert.equal((await f.post({...refund,to:merchant.signer.address,transaction:hash()})).kind,'suspense')
  assert.equal((await f.post(refund)).kind,'refund')
  await assert.rejects(f.get(first),{status:409})
  assert.equal((await f.get(second)).verified,true)
})
integration('P19 unresolved cash requires explicit allocation, invoice void and statement totals',async()=>{
  const f=await fixture(),id=(await f.accepted('direct')).value.id
  const {reference}=await f.post(incoming())
  await assert.rejects(f.get(id))
  const match=target=>a.transaction(db=>allocate(db,f.org,reference,target,'approved-1'))
  assert.equal((await match(id)).kind,'settlement')
  assert.equal((await match(id)).kind,'duplicate')
  const invoice=(await f.accepted('invoice')).value.id
  await assert.rejects(match(invoice))
  await a.transaction(db=>voidInvoice(db,f.org,invoice))
  await assert.rejects(f.get(invoice))
  const due=(await f.accepted('invoice')).value.id
  await f.get(due)
  await assert.rejects(a.transaction(db=>voidInvoice(db,f.org,due)))
  assert.equal((await f.post(incoming(due))).kind,'settlement')
  const stmt=await statement(b.pool,f.org,new Date().toISOString().slice(0,7))
  assert.equal(stmt.currentOutstanding,'0')
  assert.deepEqual(stmt.totals,{invoice:'20000',void:'10000',settlement:'20000',suspense:'10000',release:'10000'})
})
integration('P20 changed catalog, revoked buyer, reader resumption, ACK dedup and withdrawal',async()=>{
  const isolated=await demoPair(collection(await snapshot('guardian')),{},async()=>Buffer.from('%PDF-B'))
  const f=await fixture(),reader=await f.grant('reader')
  await f.publish(isolated)
  const original=await f.accepted('invoice'),id=original.value.id
  await f.publish()
  const changed=await f.offer()
  assert.notEqual(changed.quote.value.trust.htmlSha256,original.value.trust.htmlSha256)
  const ack=digest=>f.run((db,g)=>acknowledge(db,g,id,digest),b,reader.token)
  await assert.rejects(ack(isolated.trust.receiptDigest))
  await a.pool.query('UPDATE grants SET revoked=true WHERE id=$1',[f.buyer.id])
  await assert.rejects(f.get(id),{status:401})
  const pack=await f.get(id,reader.token)
  assert.equal((await verifyDelivery(pack,original,merchant.signer.address)).htmlSha256,isolated.trust.htmlSha256)
  await assert.rejects(ack(pair.trust.receiptDigest))
  await Promise.all([ack(isolated.trust.receiptDigest),ack(isolated.trust.receiptDigest)])
  assert.equal((await one(a.pool,"SELECT count(*) n FROM audit WHERE order_id=$1 AND event='acknowledged'",[id])).n,'1')
  await a.pool.query('UPDATE artifacts SET blocked=true WHERE digest=$1',[isolated.trust.htmlSha256])
  await assert.rejects(f.get(id,reader.token))
})

function simulation(drop=false){
  const tx=hash(),stats={calls:0}
  const chain={height:async()=>100n,inspect:async(q,a)=>{
    if(!a.hash)return {hash:tx}
    assert.equal(a.hash,tx)
    return {proof:{...incoming(q.id),transaction:tx,nonce:a.nonce,blockNumber:'100',blockHash:ZeroHash}}
  }}
  const facilitator={
    verify:async p=>{
      assert.equal(p.resource,undefined)
      return {isValid:true,payer:payer.address}
    },
    settle:async()=>{
      stats.calls++
      if(drop)throw new Error('Simulated lost response')
      return {success:true,payer:payer.address,network,transaction:tx}
    }
  }
  return {chain,facilitator,stats,tx}
}
integration('P19/P21 statement arrives before the confirmed x402 event, only one settlement',async()=>{
  const f=await fixture(),offer=await f.accepted('x402'),id=offer.value.id
  const rail=simulation()
  const blank={...incoming(),transaction:rail.tx}
  assert.equal((await f.post(blank)).kind,'suspense')
  await assert.rejects(f.get(id))
  const h=await approvePayment(offer,challenge(origin,offer.value),origin,payer.privateKey)
  const r=await pay({store:a,merchant,origin,rail},f.buyer.token,id,h['PAYMENT-SIGNATURE'],h['RP-Order-Signature'])
  assert.equal(r.body.order.payment,'paid')
  assert.equal((await f.post(blank)).kind,'duplicate')
  assert.equal((await one(a.pool,'SELECT count(*) n FROM movements WHERE org=$1',[f.org])).n,'1')
  const {totals}=await statement(b.pool,f.org,new Date().toISOString().slice(0,7))
  assert.deepEqual(totals,{suspense:'10000',release:'10000',settlement:'10000'})
})
integration('P21 crash after settlement, 12 same-price requests, no second submit and no early release',async()=>{
  const f=await fixture(),offer=await f.accepted('x402'),id=offer.value.id
  const rail=simulation(true)
  const auth=await approvePayment(offer,challenge(origin,offer.value),origin,payer.privateKey)
  const send=store=>pay({store,merchant,origin,rail},f.buyer.token,id,auth['PAYMENT-SIGNATURE'],auth['RP-Order-Signature'])
  const responses=await Promise.all(Array.from({length:12},(_,i)=>send(i%2?b:a)))
  assert.ok(responses.every(r=>r.status===202))
  await assert.rejects(f.get(id))
  // A new process takes over the expired lease, recovers the missing tx, then checks the receipt.
  const restarted=connect({schema})
  try{
    await restarted.pool.query('UPDATE attempts SET next_check=now() WHERE order_id=$1',[id])
    const jobs=await work(restarted,rail.chain)
    assert.equal(jobs[0].status,'fulfilled')
    await Promise.all([reconcile(a,rail.chain,id),reconcile(restarted,rail.chain,id)])
    assert.equal((await send(restarted)).status,200)
    assert.equal(rail.stats.calls,1)
    assert.equal((await f.get(id)).verified,true)
    assert.equal((await one(b.pool,"SELECT count(*) n FROM ledger WHERE order_id=$1 AND kind='settlement'",[id])).n,'1')
  }finally{await restarted.close()}
})
integration('P21 expired unused authorizations release pending order only after positive non-payment proof',async()=>{
  const f=await fixture(),offer=await f.accepted('x402'),id=offer.value.id
  const rail=simulation(true)
  const h=await approvePayment(offer,challenge(origin,offer.value),origin,payer.privateKey)
  await pay({store:a,merchant,origin,rail},f.buyer.token,id,h['PAYMENT-SIGNATURE'],h['RP-Order-Signature'])
  await assert.rejects(reconcile(b,{inspect:async()=>{throw Error('offline')}},id))
  assert.equal((await lookup(a.pool,f.buyer,id)).payment,'pending')
  await reconcile(b,{inspect:async()=>({expired:true})},id)
  assert.equal((await lookup(a.pool,f.buyer,id)).state,'expired')
  await assert.rejects(f.get(id))
})
integration('P18–P21 loopback HTTP SDK purchase and replay, anonymous, tenant and role isolation',async()=>{
  const f=await fixture(),finance=await f.grant('finance'),reader=await f.grant('reader')
  const rail=simulation()
  const ctx={store:a,rail,merchant}
  const server=createServer((req,res)=>api(req,res))
  const cwd=await mkdtemp(join(tmpdir(),'rp25-sign-'))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url=ctx.origin='http://127.0.0.1:'+server.address().port,api=commerceApi(ctx)
  try{
    const log=[],packages=[]
    const pins={seller:merchant.signer.address,merchant:merchant.payTo,treasury:payer.address}
    const dir=join(cwd,'tmp','rp25')
    await mkdir(dir,{recursive:true,mode:0o700})
    for(const [file,body] of Object.entries({'public.json':pins,'catalog-rillo.json':pair.trust,
      'buyer.json':f.buyer,'treasury.key':payer.privateKey})){
      await writeFile(join(dir,file),typeof body==='string'?body:JSON.stringify(body),{mode:0o600})
    }
    const args={origin:url,buyer:f.buyer,caseId:'demo',sku:'rillo',product:pair.trust,pins,history:join(dir,'observed'),
      approve:input=>treasury(input,{cwd,port:server.address().port}),
      log:event=>log.push(event),remember:()=>{},deliver:pack=>packages.push(pack)}
    const first=await purchase(args)
    assert.deepEqual(log,['quote','accepted','challenge','paid','verified','received'])
    ctx.store=b
    await purchase({...args,approve:()=>assert.fail('second payment requested')})
    await purchase({...args,resume:true,existing:first.quote,approve:()=>assert.fail('resume requested payment')})
    assert.equal(rail.stats.calls,1)
    assert.equal(packages[0].pdf,packages[1].pdf)
    // Restore an older service snapshot after this receiver already observed a revocation.
    await writeFile(join(args.history,pair.trust.htmlSha256,'2-revoked'),'')
    await assert.rejects(purchase({...args,resume:true,existing:first.quote}),/回退/)
    assert.equal(packages.length,3)
    assert.equal(rail.stats.calls,1)
    const base=url+'/api/commerce'
    const auth=token=>({authorization:'Bearer '+token,'content-type':'application/json'})
    const post=async(path,token)=>fetch(base+path,{method:'POST',headers:auth(token),body:'{}'})
    assert.equal((await fetch(base)).status,401)
    assert.equal((await post('/orders/'+first.quote.value.id+'/pickup',finance.token)).status,403)
    assert.equal((await post('/quotes',reader.token)).status,403)
    const info=await (await fetch(base,{headers:auth(finance.token)})).json()
    assert.equal(info.entries.length,1)
    assert.equal(info.products.length,0)
    assert.equal(info.orders[0].subject,undefined)
    assert.equal(info.orders[0].delivery,'received')
    assert.equal((await post('/orders/'+first.quote.value.id+'/pickup',reader.token)).status,200)
    assert.equal((await fetch(base,{headers:{...auth(f.buyer.token),origin:'https://example.org'}})).status,403)
    assert.equal((await fetch(base+'/quotes',{method:'POST',headers:auth(f.buyer.token),body:' '.repeat(5000)})).status,413)
    const other=await fixture()
    assert.equal((await post('/orders/'+first.quote.value.id+'/pickup',other.buyer.token)).status,404)
  }finally{
    server.closeAllConnections()
    await new Promise(resolve=>server.close(resolve))
    await rm(cwd,{recursive:true,force:true})
  }
})

const preview={issue:(c,opts)=>demoPair(c,opts,async()=>Buffer.from('%PDF-scoped'))}
integration('P33 private searches survive a pool switch, consume once, reject mixed scopes and recover after pickup',async()=>{
  const f=await fixture(),run=(roles,fn)=>a.transaction(async db=>fn(db,await principal(db,f.buyer.token,roles)))
  const search=searches(preview),sku='rillo'
  const [first,again,second]=await Promise.all(['agent','agent','keeper'].map(sample=>search(run,{sku,sample})))
  assert.equal(first.searchId,again.searchId)
  assert.notEqual(first.subject,second.subject)
  assert.equal(first.records,17)
  assert.equal(first.grade,undefined)
  const input={caseId:'SPEC',requestId:'retry',sku,rail:'direct',searchId:first.searchId}
  const offer=(data,token=f.buyer.token)=>f.run((db,g)=>quote(db,g,data,merchant),b,token)
  const other=await f.grant('buyer')
  await assert.rejects(offer(input,other.token),{status:409})
  await assert.rejects(offer({...input,sku:'guardian'}),{status:409})
  await assert.rejects(offer({...input,amount:'1'}))
  const all=await Promise.all(Array.from({length:8},()=>offer(input)))
  const {order,quote:q}=all[0]
  assert.equal(new Set(all.map(o=>o.order.id)).size,1)
  assert.equal(order.subject,first.subject)
  assert.equal(order.payTo,merchant.payTo)
  await assert.rejects(offer({...input,searchId:second.searchId}),{status:409})
  await assert.rejects(offer({...input,requestId:'another'}),{status:409})
  const next=await offer({...input,requestId:'next',searchId:second.searchId})
  assert.equal(next.order.subject,second.subject)
  assert.equal((await one(b.pool,'SELECT digest FROM catalog WHERE org=$1',[f.org])).digest,pair.trust.htmlSha256)
  await f.accept(order.id)
  const repeated=await search(run,{sku,sample:'agent'})
  const conflict=await offer({...input,requestId:'again',searchId:repeated.searchId})
  await assert.rejects(f.accept(conflict.order.id),{status:409})
  await assert.rejects(f.get(order.id),{status:409})
  const paid=incoming(order.id)
  await f.post(paid)
  const [pack,redownload]=await Promise.all([f.get(order.id),f.get(order.id)])
  assert.deepEqual(pack.manifest.issuance,redownload.manifest.issuance)
  assert.equal((await verifyDelivery(pack,q,merchant.signer.address)).signedFiles,'match')
  assert.equal(pack.report.subject.value,first.subject)
  assert.match(Buffer.from(pack.html,'base64').toString(),/Rillo Address Activity Report/)
  await assert.rejects(verifyDelivery({...pack,manifest:{...pack.manifest,issuance:null}},q,merchant.signer.address))
  await assert.rejects(verifyDelivery(pack,next.quote,merchant.signer.address))
  assert.equal((await one(a.pool,"SELECT count(*) n FROM audit WHERE event='issued' AND order_id=$1",[order.id])).n,'1')
  const stale=await search(run,{sku,sample:'rillo'})
  await b.pool.query("UPDATE report_searches SET expires=now() WHERE id=$1",[stale.searchId])
  await assert.rejects(offer({...input,requestId:'stale',searchId:stale.searchId}),{status:409})
})

integration('P33 selected Guardian transactions, no address grade, invoice due and signed handoff',async()=>{
  const f=await fixture(),sku='guardian'
  const archived=await snapshot('guardian')
  const c=collection(archived)
  const hashes=c.protocol.rows.map(r=>r.txHash).reverse()
  const search=searches({...preview,read:async()=>archived})
  await a.transaction(db=>publishProduct(db,{org:f.org,sku,title:'Guardian',amount:'10000',...pair}))
  const run=(roles,fn)=>f.run(fn)
  await assert.rejects(search(run,{sku,hashes:hashes.slice(1)}),{status:422})
  const result=await search(run,{sku,hashes})
  const {order,quote:q}=await f.run((db,g)=>quote(db,g,{sku,searchId:result.searchId,
    caseId:'SPEC',requestId:'G',rail:'invoice'},merchant))
  await f.accept(order.id)
  const pack=await f.get(order.id)
  await verifyDelivery(pack,q,merchant.signer.address)
  assert.equal(pack.manifest.delivery.value.payment,'due')
  assert.equal(pack.report.protocol.score.grade,null)
  assert.deepEqual(q.value.search.hashes,hashes.sort())
})

integration('P33 buyer-selected Rillo → approved x402 SDK → issue → verify → ACK, simulated facilitator',async()=>{
  const f=await fixture(),rail=simulation(),live=process.env.RP_SEARCH_LIVE==='1'
  const ctx={store:a,rail,merchant,preparation:live?{}:preview}
  const server=createServer((req,res)=>api(req,res))
  const cwd=await mkdtemp(join(tmpdir(),'rp33-sdk-'))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url=ctx.origin='http://127.0.0.1:'+server.address().port,api=commerceApi(ctx)
  try{
    const pins={seller:merchant.signer.address,merchant:merchant.payTo,treasury:payer.address}
    const dir=join(cwd,'tmp','rp25')
    await mkdir(dir,{recursive:true,mode:0o700})
    for(const [file,body] of Object.entries({'public.json':pins,'buyer.json':f.buyer,'treasury.key':payer.privateKey})){
      await writeFile(join(dir,file),typeof body==='string'?body:JSON.stringify(body),{mode:0o600})
    }
    const post=client(url,f.buyer),sku='rillo',caseId='S33',requestId='try1'
    const address=pair.trust.subject
    const body=live?{sku,address}:{sku,sample:'agent'}
    await assert.rejects(client(url,await f.grant('finance'))('/search',body),/HTTP 403/)
    const {data:s}=await post('/search',body)
    assert.equal(s.subject,address)
    assert.equal(s.source,live?'live':'sample')
    const {data:{quote:q}}=await post('/quotes',{caseId,requestId,sku,rail:'x402',searchId:s.searchId})
    const id=q.value.id
    await post('/orders/'+id+'/accept')
    const log=[],delivered=[]
    const args={origin:url,buyer:f.buyer,caseId,sku,requestId,product:q.value.trust,pins,existing:q,
      history:join(dir,'observed'),approve:input=>treasury(input,{cwd,port:server.address().port}),
      log:event=>log.push(event),remember:()=>{},deliver:pack=>delivered.push(pack)}
    await assert.rejects(purchase(args),/未批准/)
    assert.equal(rail.stats.calls,0)
    log.length=0
    await writeFile(join(dir,'approved-'+id+'.json'),JSON.stringify(q),{mode:0o600})
    await purchase(args)
    assert.deepEqual(log,['quote','accepted','challenge','paid','verified','received'])
    await purchase({...args,resume:true,approve:()=>assert.fail('unexpected second charge')})
    assert.equal(rail.stats.calls,1)
    assert.equal(delivered[0].report.subject.value,address)
    assert.deepEqual(delivered[0].manifest.issuance,delivered[1].manifest.issuance)
    assert.equal((await post('/orders/'+id+'/status')).data.order.delivery,'received')
    console.log({source:s.source,height:s.height,records:s.records,order:id,issuer:'local-demo',
      settlement:'simulated',calls:rail.stats.calls,bytes:Buffer.from(delivered[0].pdf,'base64').length})
  }finally{
    server.closeAllConnections()
    server.close()
    await rm(cwd,{recursive:true,force:true})
  }
})

integration('P35 a confirmed revert reopens nonce lookup without another submission',async()=>{
  const f=await fixture(),offer=await f.accepted('x402'),id=offer.value.id
  const rail=simulation()
  const {baseReader}=await import('../src/commerce/base.mjs')
  let finalTime=0n
  rail.chain=baseReader({
    getChainId:async()=>84532,getBlockNumber:async()=>100n,
    getTransactionReceipt:async()=>({status:'reverted',transactionHash:rail.tx,blockNumber:98n,blockHash:ZeroHash}),
    getBlock:async()=>({number:99n,hash:ZeroHash,timestamp:finalTime}),
    request:async()=>[],call:async()=>({data:ZeroHash})
  })
  const h=await approvePayment(offer,challenge(origin,offer.value),origin,payer.privateKey)
  const response=await pay({store:a,merchant,origin,rail},f.buyer.token,id,h['PAYMENT-SIGNATURE'],h['RP-Order-Signature'])
  assert.equal(response.status,202)
  const attempt=await one(a.pool,'SELECT hash,valid_before FROM attempts WHERE order_id=$1',[id])
  assert.equal(attempt.hash,null)
  await reconcile(b,rail.chain,id)
  assert.equal((await lookup(a.pool,f.buyer,id)).payment,'pending')
  finalTime=BigInt(attempt.valid_before)+1n
  await reconcile(b,rail.chain,id)
  assert.equal((await lookup(a.pool,f.buyer,id)).state,'expired')
  assert.equal(rail.stats.calls,1)
  await assert.rejects(f.get(id))
})
