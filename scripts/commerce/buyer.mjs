
import {isDeepStrictEqual} from 'node:util'
import {setTimeout as wait} from 'node:timers/promises'
import {Wallet} from 'ethers'
import {privateKeyToAccount} from 'viem/accounts'
import {x402Client} from '@x402/core/client'
import {ExactEvmScheme} from '@x402/evm/exact/client'
import {decodePaymentRequiredHeader,encodePaymentSignatureHeader,decodePaymentResponseHeader} from '@x402/core/http'
import {settlement} from '../../src/commerce/settlement.mjs'
import {challenge} from '../../src/commerce/x402.mjs'
import {current} from './monitor.mjs'
import {network,asset,bind,authenticateEnvelope,ensure,verifyDelivery,label,uuid} from '../../src/commerce/proof.mjs'

export async function approvePayment(offer,required,origin,key){
  const q=offer.value
  const signer=privateKeyToAccount(key)
  ensure(q.payer===signer.address&&isDeepStrictEqual(challenge(origin,q),required)&&
    Date.parse(q.expiresAt)>Date.now()+125000,'付款请求与签署的报价不一致')
  const sdk=new x402Client().register(network,new ExactEvmScheme(signer))
  if(settlement.chainId===400){
    ensure(q.amount==='10000'&&q.asset===asset&&q.network===network,'Unapproved ME payment')
    sdk.setSpendControls({allowedAssets:[{network,asset,maxAmountPerPayment:'10000'}]})
  }
  const payload=await sdk.createPaymentPayload(required)
  const approval=await new Wallet(key).signMessage(bind(offer,payload.payload.authorization.nonce))
  return {'PAYMENT-SIGNATURE':encodePaymentSignatureHeader(payload),'RP-Order-Signature':approval}
}

export function client(origin,buyer){
  ensure(buyer.origin ? buyer.origin===origin && /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin)
    : /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  return async function post(path,body={},headers={}){
    const response=await fetch(origin+'/api/commerce'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(path==='/search'?210000:115000),
      body:JSON.stringify(body),headers:{Authorization:'Bearer '+buyer.token,'Content-Type':'application/json',...headers}})
    const data=await response.json()
    if(!response.ok&&response.status!==402)throw Error('HTTP '+response.status+' '+data.error)
    return {data,headers:response.headers,status:response.status}
  }
}

export function checkOffer(quote,{buyer,pins,product,caseId,sku,requestId}){
  const q=authenticateEnvelope('quote',quote,pins.seller)
  if(q.search)ensure(uuid(q.search.searchId)&&q.search.sku===sku&&q.search.subject===q.trust.subject&&
    q.search.amount===q.amount&&q.trust.purpose==='local-demo','Search scope does not match this quote.')
  ensure(label(sku)&&label(caseId)&&uuid(q.id)&&q.caseId===caseId&&q.sku===sku&&q.requestId===requestId&&q.org===buyer.org&&q.grantId===buyer.id&&
    q.payTo===pins.merchant&&q.payer===pins.treasury&&q.payTo!==q.payer&&q.network===network&&q.asset===asset&&
    q.amount==='10000'&&q.rail==='x402'&&Object.keys(product).every(k=>product[k]===q.trust[k]),'采购授权、价格或指定版本不匹配')
  return q
}

export async function purchase({origin,buyer,pins,product,caseId,sku,approve,remember,deliver,history,log=()=>{},requestId='buy-1',existing,resume=false}){
  ensure(typeof history==='string'&&history.length>0,'请指定机构已见版次存储目录')
  const post=client(origin,buyer)
  if(resume)ensure(existing,'恢复原单需要独立保留的报价')
  const quote=existing||(await post('/quotes',{caseId,sku,rail:'x402',requestId})).data.quote
  const q=checkOffer(quote,{buyer,pins,product,caseId,sku,requestId})
  await remember(quote)
  log('quote',{order:q.id,product:q.sku,amount:q.amount,network})
  const order='/orders/'+q.id+'/'
  const accepted=await post(order+(resume?'status':'accept'))
  ensure(accepted.data.order.status==='accepted','订单无法确认')
  log('accepted',{payment:accepted.data.order.payment})
  let paid=await post(order+(resume?'sync':'pay'))
  if(!resume&&paid.status===402){
    const required=decodePaymentRequiredHeader(paid.headers.get('payment-required'))
    log('challenge',{http:402,version:required.x402Version})
    const headers=await approve({quote,required,origin})
    paid=await post(order+'pay',{},headers)
  }
  for(let i=0;i<25&&paid.status===202;i++){
    if(!i)log('pending',{message:'已提交，正在核对链上凭证'})
    await wait(3000)
    try{paid=await post(order+'sync')}catch(e){if(!e.message.startsWith('HTTP 503')) throw e}
  }
  ensure(paid.status===200&&paid.data.order.payment==='paid','结算待查，请保留原订单号，禁止另行付款')
  const response=decodePaymentResponseHeader(paid.headers.get('payment-response')),proof=paid.data.proof
  ensure(response.success&&response.network===network&&response.transaction===proof.transaction&&
    proof.orderId===q.id&&proof.from===q.payer&&proof.to===q.payTo&&proof.amount===q.amount&&proof.asset===asset&&
    proof.network===network,'支付回执与订单不一致')
  log('paid',{transaction:proof.transaction,block:proof.blockNumber,logIndex:proof.logIndex})
  const pack=(await post(order+'pickup')).data
  ensure(pack.report&&isDeepStrictEqual(pack.manifest.quote,quote),'交付数据不完整')
  const check=await verifyDelivery(pack,quote,pins.seller)
  ensure(pack.manifest.delivery.value.reference===proof.transaction,'交付凭证未绑定本次支付')
  const live=await current({origin,buyer,pin:pins.seller,history},quote,pack.manifest.delivery)
  ensure(['active','superseded'].includes(live.value.state)&&!live.value.includedEdition,'交付状态已变化，请核对原单',409)
  log('verified',{reportId:check.reportId,revision:check.revision,signedFiles:check.signedFiles,currentStatus:live.value.state})
  await deliver(pack,proof,quote)
  const ack=await post(order+'ack',{receiptDigest:check.receiptDigest})
  ensure(ack.data.received)
  log('received',{order:q.id,receiptDigest:check.receiptDigest})
  return {check,proof,quote}
}
