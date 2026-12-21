import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {join} from 'node:path'
import {connect} from '../../src/commerce/db.mjs'
import {allow} from '../../src/commerce/access.mjs'
import {publishProduct} from '../../src/commerce/orders.mjs'
import {verifyDelivery} from '../../src/commerce/proof.mjs'
import {settlement} from '../../src/commerce/settlement.mjs'
import {accounts} from '../../src/passport/protocol/config.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {commerceApi} from '../../web/commerce-api.mjs'
import {snapshot} from '../protocol/samples.mjs'
import {demoPair} from '../delivery/pair.mjs'
import {client,purchase,approvePayment} from '../commerce/buyer.mjs'
import {independentReader,meRail} from './rail.mjs'

export async function runCheckout({dir,save,read,payer,merchant,relay,url,abi,codeHash,live,beforeSubmit}){
  const store=connect()
  let handler
  const server=createServer((req,res)=>handler(req,res))
  const sku='rillo', org='ME-Lab'
  const pins={seller:merchant.signer.address,merchant:merchant.payTo,treasury:payer.address}
  const rail=meRail({url,relay,abi,codeHash,payer:payer.address,payee:merchant.payTo,
    rememberHash:async hash=>{
      await save('payment-tx.json',{hash})
      console.log('Payment submitted',hash)
      if(!live)await relay.provider.send('anvil_mine',['0x5'])
    }})
  try{
    await store.migrate()
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const origin='http://127.0.0.1:'+server.address().port
    handler=commerceApi({origin,merchant,store,rail})
    let buyer=await read('buyer.json')
    if(!buyer){
      const pair=await demoPair(collection(await snapshot('agent')),{view:{lang:'en',pdfFile:'rillo.pdf'}})
      buyer=await store.transaction(async db=>{
        const g=await allow(db,org,'buyer',payer.address)
        await publishProduct(db,{org,sku,title:'Rillo Address Activity Report',amount:'10000',...pair})
        return g
      })
      await save('buyer.json',buyer)
    }
    const post=client(origin,buyer)
    const previous=await read('authorized.json')
    let quote=previous?.quote??await read('quote.json')
    if(!quote){
      const search=(await post('/search',{sku,address:accounts.agent})).data
      assert.equal(search.source,'live')
      assert.equal(search.subject,accounts.agent)
      console.log('Live Rillo lookup',search.records,search.height)
      quote=(await post('/quotes',{caseId:'ME-'+randomUUID(),requestId:randomUUID(),sku,
        searchId:search.searchId,rail:'x402'})).data.quote
      assert.deepEqual(quote.value.search,search)
      await save('quote.json',quote)
    }
    const {caseId,requestId,search}=quote.value
    assert.equal(search.subject,accounts.agent)
    assert.equal(search.source,'live')
    assert.equal(quote.value.asset,settlement.asset)
    const path='/orders/'+quote.value.id+'/'
    let resume=false
    if(previous){
      const {data}=await post(path+'status')
      assert.deepEqual(data.quote,quote)
      assert.equal(data.order.status,'accepted')
      resume=data.order.payment!=='unpaid'
      if(!resume){
        // Only our local API can forward a signature. Its unique reservation
        // commits before contacting the relay. An interruption before receipt
        // can retry this same accepted order without making a second purchase.
        const pending=await store.pool.query('SELECT 1 FROM attempts WHERE order_id=$1',[quote.value.id])
        assert.equal(pending.rowCount,0)
        assert.equal(await read('payment-tx.json'),undefined)
      }
    }
    const log=(event,d)=>console.log(event,JSON.stringify(d))
    const {proof,check}=await purchase({origin,buyer,pins,caseId,requestId,sku,
      history:join(dir,'observed'),existing:quote,product:quote.value.trust,resume,
      log,remember:async()=>{},
      approve:async({required})=>{
        assert.equal(required.accepts[0].network,'eip155:400')
        const headers=await approvePayment(quote,required,origin,payer.privateKey)
        // This one-time file is written before the first signed request.
        if(!previous)await save('authorized.json',{quote})
        if(!live)await beforeSubmit?.()
        return headers
      },
      deliver:async(pack,receipt,offer)=>{
        const r=await independentReader(url).inspect(offer.value,{hash:receipt.transaction,nonce:receipt.nonce})
        assert.deepEqual(r.proof,receipt)
        const bad=Buffer.from(pack.pdf,'base64')
        bad[0]^=1
        await assert.rejects(verifyDelivery({...pack,pdf:bad.toString('base64')},quote,pins.seller))
        for(const ext of ['html','pdf'])await save('rillo.'+ext,Buffer.from(pack[ext],'base64'),true)
        for(const [name,value] of Object.entries({payment:receipt,report:pack.report,manifest:pack.manifest}))
          await save(name+'.json',value,true)
      }})
    const status=(await post(path+'status')).data.order
    assert.equal(status.delivery,'received')
    const copy=(await post(path+'pickup')).data
    assert.deepEqual(await verifyDelivery(copy,quote,pins.seller),check)
    return {search,proof,check,order:quote.value.id,acknowledged:true,redelivery:true,tamperRejected:true}
  }finally{
    server.close()
    server.closeAllConnections()
    await store.close()
  }
}
