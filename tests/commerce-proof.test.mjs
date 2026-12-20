
import test from 'node:test'
import assert from 'node:assert/strict'
import {Wallet,Interface,ZeroHash,hexlify,randomBytes} from 'ethers'
import {network,asset,contract,verifyDelivery,signEnvelope} from '../src/commerce/proof.mjs'
import {challenge,checkAuthorization} from '../src/commerce/x402.mjs'
import {attest,baseReader} from '../src/commerce/base.mjs'
import {approvePayment} from '../scripts/commerce/buyer.mjs'
import {demoPair} from '../scripts/delivery/pair.mjs'
import {collection} from '../src/passport/protocol/index.mjs'
import {snapshot} from '../scripts/protocol/samples.mjs'

const seller=Wallet.createRandom(),payer=Wallet.createRandom(),payTo=Wallet.createRandom().address
const origin='http://127.0.0.1:4850'
const q={rail:'x402',id:'A',org:'A',payTo,payer:payer.address,network,asset,amount:'10000',
  expiresAt:new Date(Date.now()+300000).toISOString()}

test('P21 recovery spans bounded log ranges without advancing past finalized empty blocks',async()=>{
  const calls=[],target=73845996n,tx=hexlify(randomBytes(32))
  let found=true
  const rpc={
    getChainId:async()=>84532,getBlockNumber:async()=>target+900n,
    request:async({method,params:[range]})=>{
      assert.equal(method,'eth_getLogs')
      const start=BigInt(range.fromBlock),end=BigInt(range.toBlock)
      assert.ok(end-start<128n)
      calls.push([start,end])
      return found&&start<=target&&target<=end?[{transactionHash:tx}]:[]
    },
    getBlock:async()=>({number:target-120n,timestamp:100n})
  }
  const a={start_block:String(target-135n),valid_before:'200',nonce:ZeroHash}
  const chain=baseReader(rpc)
  assert.deepEqual(await chain.inspect(q,a),{hash:tx})
  assert.deepEqual(calls,[[target-135n,target-8n],[target-7n,target+120n]])
  found=false
  assert.deepEqual(await chain.inspect(q,a),{cursor:String(target-119n)})
  assert.equal(calls.length,6)
  rpc.getBlock=async()=>({number:target+800n,timestamp:500n})
  rpc.call=async()=>({data:ZeroHash})
  assert.deepEqual(await chain.inspect(q,a),{expired:true})
  rpc.call=async()=>({data:'0x'+'0'.repeat(63)+'1'})
  assert.deepEqual(await chain.inspect(q,a),{cursor:String(target-135n+512n)})
  rpc.request=async()=>{throw Error('RPC unavailable')}
  await assert.rejects(chain.inspect(q,a),/RPC unavailable/)
})

test('P21 SDK v2 exact, independent order binding, wrong terms and payer',async()=>{
  const quote=await signEnvelope('quote',q,seller),terms=challenge(origin,q)
  const h=await approvePayment(quote,terms,origin,payer.privateKey)
  const check=offer=>checkAuthorization(h['PAYMENT-SIGNATURE'],h['RP-Order-Signature'],terms,offer)
  assert.equal(check(quote).payload.authorization.from,payer.address)
  assert.throws(()=>check({...quote,value:{...q,id:'B'}}))
  assert.throws(()=>checkAuthorization('bad',h['RP-Order-Signature'],terms,quote))
  await assert.rejects(approvePayment(quote,terms,origin,seller.privateKey))
  for(const changes of [{network:'eip155:1'},{amount:'10001'},{payTo:payer.address},{asset:payTo},{scheme:'upto'}]){
    const bad=structuredClone(terms)
    Object.assign(bad.accepts[0],changes)
    await assert.rejects(approvePayment(quote,bad,origin,payer.privateKey))
  }
})
test('P21 actual receipt matching requires both unique authorization and exact transfer',()=>{
  const iface=new Interface(['event AuthorizationUsed(address indexed authorizer,bytes32 indexed nonce)',
    'event Transfer(address indexed from,address indexed to,uint256 value)'])
  const nonce=hexlify(randomBytes(32))
  const payment={hash:hexlify(randomBytes(32)),nonce}
  function log(name,args,logIndex){
    return {address:asset,logIndex,...iface.encodeEventLog(iface.getEvent(name),args)}
  }
  const use=log('AuthorizationUsed',[q.payer,nonce],0),transfer=log('Transfer',[q.payer,q.payTo,10000],1)
  const receipt={status:'success',transactionHash:payment.hash,blockNumber:15n,blockHash:ZeroHash,logs:[use,transfer]}
  assert.equal(attest(receipt,q,payment).logIndex,1)
  for(const logs of [[use],[transfer],[use,transfer,transfer],[use,{...transfer,address:q.payer}],
    [use,log('Transfer',[q.payer,q.payTo,10001],1)],[use,log('Transfer',[q.payer,q.payer,10000],1)]]){
    assert.throws(()=>attest({...receipt,logs},q,payment))
  }
  assert.throws(()=>attest(receipt,q,{...payment,nonce:ZeroHash}))
  assert.throws(()=>attest({...receipt,status:'reverted'},q,payment))
})
test('P20 offline verification rejects swapped orders, editions, machine report, HTML and PDF changes',async()=>{
  const {html,pdf,trust}=await demoPair(collection(await snapshot('agent')),{},async()=>Buffer.from('%PDF-test'))
  const quote=await signEnvelope('quote',{...q,trust:contract(trust,pdf)},seller)
  const {receiptDigest}=trust
  const delivery=await signEnvelope('delivery',{orderId:q.id,org:q.org,quoteSignature:quote.signature,receiptDigest,payment:'paid',reference:ZeroHash},seller)
  const pack={html:html.toString('base64'),pdf:pdf.toString('base64'),manifest:{quote,delivery,receiptDigest}}
  const v=await verifyDelivery(pack,quote,seller.address)
  assert.equal(v.signedFiles,'match')
  for(const change of [{report:{}},{html:'YQ=='},{pdf:'Yg=='},{manifest:{...pack.manifest,receiptDigest:'bad'}},
    {manifest:{...pack.manifest,quote:{}}}]){
    await assert.rejects(verifyDelivery({...pack,...change},quote,seller.address))
  }
  await assert.rejects(verifyDelivery(pack,await signEnvelope('quote',{...quote.value,id:'B'},seller),seller.address))
  await assert.rejects(verifyDelivery(pack,quote,payer.address))
})
