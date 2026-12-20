
import {isDeepStrictEqual} from 'node:util'
import {verifyMessage,verifyTypedData} from 'ethers'
import {HTTPFacilitatorClient,decodePaymentSignatureHeader,encodePaymentRequiredHeader,encodePaymentResponseHeader} from '@x402/core/http'
import {principal} from './access.mjs'
import {audit,one} from './db.mjs'
import {authorizeOrder,checkStock,lookup,view} from './orders.mjs'
import {CommerceError,ensure,bind,network,asset} from './proof.mjs'
import {record} from './ledger.mjs'
import {settlement} from './settlement.mjs'
import {baseReader} from './base.mjs'

export const testRail=()=>({
  facilitator:new HTTPFacilitatorClient({url:'https://www.x402.org/facilitator',timeoutMs:45000}),
  chain:baseReader()
})
export const resourcePath=id=>'/api/commerce/orders/'+id+'/pay'
export function challenge(origin,q){
  ensure(q.rail==='x402'&&q.network===network&&q.asset===asset)
  return {x402Version:2,resource:{url:origin+resourcePath(q.id),description:'Risk Passport',mimeType:'application/json'},
    accepts:[{scheme:'exact',network,amount:q.amount,asset,payTo:q.payTo,maxTimeoutSeconds:120,extra:{name:settlement.name,version:settlement.version}}]}
}
const transferTypes={TransferWithAuthorization:[
  {name:'from',type:'address'},{name:'to',type:'address'},{name:'value',type:'uint256'},
  {name:'validAfter',type:'uint256'},{name:'validBefore',type:'uint256'},{name:'nonce',type:'bytes32'}
]}
export function checkAuthorization(header,approval,challenge,quote){
  try{
    const p=decodePaymentSignatureHeader(header)
    const a=p.payload.authorization,q=quote.value,now=Math.floor(Date.now()/1000)
    ensure(p.x402Version===2&&isDeepStrictEqual(p.accepted,challenge.accepts[0])&&isDeepStrictEqual(p.resource,challenge.resource))
    ensure(a.from===q.payer&&a.to===q.payTo&&a.value===q.amount&&a.validAfter==='0'&&
      /^\d{10}$/.test(a.validBefore)&&+a.validBefore>now+5&&+a.validBefore<=now+125&&
      +a.validBefore*1000<=Date.parse(q.expiresAt)&&/^0x[a-f0-9]{64}$/.test(a.nonce))
    ensure(verifyMessage(bind(quote,a.nonce),approval)===q.payer)
    const domain={name:settlement.name,version:settlement.version,chainId:settlement.chainId,verifyingContract:asset}
    ensure(verifyTypedData(domain,transferTypes,a,p.payload.signature)===q.payer)
    // Send neither the private order URL nor the institution's mandate to the facilitator.
    ensure(Object.keys(a).length===6)
    return {x402Version:2,accepted:p.accepted,payload:{authorization:a,signature:p.payload.signature}}
  }catch{throw new CommerceError(400,'付款授权与本单不匹配')}
}

export async function reconcile(store,chain,id){
  const a=await one(store.pool,`SELECT a.*,o.org,o.quote FROM attempts a JOIN orders o ON o.id=a.order_id
    WHERE a.order_id=$1 AND NOT done`,[id])
  if(!a)return
  const result=await chain.inspect(a.quote.value,a)
  await store.transaction(async db=>{
    const r=await lookup(db,{org:a.org},id,true)
    if(r.payment!=='pending')return
    if(result.reverted){
      const cleared=await db.query(`UPDATE attempts SET hash=NULL,next_check=now()
        WHERE order_id=$1 AND hash=$2 AND NOT done`,[id,result.reverted])
      if(cleared.rowCount)await audit(db,id,'chain','relay-reverted',{hash:result.reverted})
    }else if(result.hash){
      await db.query('UPDATE attempts SET hash=coalesce(hash,$2),next_check=now() WHERE order_id=$1',[id,result.hash])
    }else if(result.proof){
      const posted=await record(db,r.org,result.proof,'x402')
      ensure(posted.kind==='settlement','到账与订单不匹配',409)
      await db.query('UPDATE attempts SET proofs=$2,done=true WHERE order_id=$1',[id,result.proof])
    }else if(result.expired){
      const ended=await one(db,'UPDATE attempts SET done=true WHERE order_id=$1 AND hash IS NULL RETURNING order_id',[id])
      if(!ended)return
      await db.query("UPDATE orders SET state='expired',payment='unpaid' WHERE id=$1",[id])
      await audit(db,id,'chain','authorization-expired-unused')
    }else if(result.cursor){
      await db.query('UPDATE attempts SET start_block=greatest(start_block,$2) WHERE order_id=$1',[id,result.cursor])
    }
  })
}

// One short claim transaction, external I/O outside of it. A dead worker's lease expires.
export async function work(store,chain){
  const jobs=await store.pool.query(`UPDATE attempts SET checked=checked+1,
    next_check=now()+interval '1 second' * least(300,10+checked*5)
    WHERE order_id IN (SELECT order_id FROM attempts WHERE NOT done AND next_check<=now()
      ORDER BY next_check FOR UPDATE SKIP LOCKED LIMIT 4) RETURNING order_id`)
  return Promise.allSettled(jobs.rows.map(job=>reconcile(store,chain,job.order_id)))
}
async function buyerOrder(db,token,id,lock=false){
  const g=await principal(db,token,['buyer'])
  const r=await lookup(db,g,id,lock)
  ensure(r.grant_id===g.id&&r.rail==='x402'&&r.state==='accepted','请先确认该采购订单',409)
  return {r,g}
}
export async function paymentStatus(store,token,id){
  const {r,g}=await buyerOrder(store.pool,token,id)
  const proof=(await one(store.pool,'SELECT proofs FROM attempts WHERE order_id=$1',[id]))?.proofs
  const settled=r.payment==='paid'&&proof
  const headers=settled?{'PAYMENT-RESPONSE':encodePaymentResponseHeader({
    success:true,transaction:r.tx,network:proof.network,payer:proof.from,amount:r.amount})}:{}
  return {status:r.payment==='pending'?202:200,headers,body:{order:view(r,g.role),proof}}
}
export async function pay({store,rail,merchant,origin},token,id,header,approval){
  const {r,g}=await buyerOrder(store.pool,token,id)
  if(r.payment!=='unpaid')return paymentStatus(store,token,id)
  const q=authorizeOrder(r,g,merchant.signer.address)
  ensure(q.payTo===merchant.payTo&&Date.parse(q.expiresAt)>Date.now()+125000,'请重新询价',409)
  const required=challenge(origin,q),terms=required.accepts[0]
  if(!header)await rail.preflight?.()
  if(!header)return {status:402,headers:{'PAYMENT-REQUIRED':encodePaymentRequiredHeader(required)},body:required}
  const payload=checkAuthorization(header,approval,required,r.quote)
  const auth=payload.payload.authorization
  const head=await rail.chain.height()
  const reserved=await store.transaction(async db=>{
    const latest=await buyerOrder(db,token,id,true)
    if(latest.r.payment!=='unpaid')return false
    authorizeOrder(latest.r,latest.g,merchant.signer.address)
    await checkStock(db,q)
    const a=await one(db,`INSERT INTO attempts(order_id,nonce,start_block,valid_before)
      VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING order_id`,[id,auth.nonce,head-3n,auth.validBefore])
    ensure(a,'付款标识已被占用',409)
    await db.query("UPDATE orders SET payment='pending' WHERE id=$1",[id])
    await audit(db,id,g.id,'payment-pending')
    return true
  })
  if(!reserved)return paymentStatus(store,token,id)
  // The reservation survives verify/settle timeouts, crashes and duplicate HTTP requests.
  let step='verify'
  try{
    const check=await rail.facilitator.verify(payload,terms)
    ensure(check.isValid&&check.payer?.toLowerCase()===q.payer.toLowerCase(),'未通过支付核验',409)
    step='authority'
    const before=await buyerOrder(store.pool,token,id)
    authorizeOrder(before.r,before.g,merchant.signer.address)
    ensure(before.r.payment==='pending'&&Number(auth.validBefore)>Date.now()/1000,'本次授权已失效',409)
    step='settle'
    const receipt=await rail.facilitator.settle(payload,terms)
    ensure(receipt.success&&receipt.network===network&&/^0x[\da-f]{64}$/i.test(receipt.transaction),'待核对结算',409)
    await store.pool.query('UPDATE attempts SET hash=$2,next_check=now() WHERE order_id=$1',[id,receipt.transaction])
    step='confirm'
    await reconcile(store,rail.chain,id)
  }catch(e){
    const code=String(e.invalidReason||e.errorReason||e.code||e.name).slice(0,50).replace(/[^a-zA-Z0-9_-]/g,'')
    await audit(store.pool,id,'gateway','recheck',{step,code})
    console.warn('Payment pending',step,code)
    await store.pool.query("UPDATE attempts SET next_check=now() WHERE order_id=$1",[id])
  }
  return paymentStatus(store,token,id)
}
