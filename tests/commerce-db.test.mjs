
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
import {approvePayment,purchase} from '../scripts/commerce/buyer.mjs'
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
