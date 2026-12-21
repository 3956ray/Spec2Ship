
import {settlement} from './settlement.mjs'
import {isDeepStrictEqual} from 'node:util'
import {getAddress} from 'ethers'
import {one,audit} from './db.mjs'
import {lookup} from './orders.mjs'
import {ensure,money,uuid,label,network,asset} from './proof.mjs'

const txPattern=/^0x[0-9a-fA-F]{64}$/
export function movementReference(p){
  ensure(/^eip155:[1-9]\d{0,12}$/.test(p.network)&&txPattern.test(p.transaction)&&
    Number.isSafeInteger(p.logIndex)&&p.logIndex>=0,'请提供网络、交易和事件序号')
  return [p.network,p.transaction.toLowerCase(),p.logIndex].join(':')
}

async function post(db,org,id,kind,amount,reference){
  await db.query('INSERT INTO ledger(org,order_id,kind,amount,reference) VALUES($1,$2,$3,$4,$5)',
    [org,id,kind,amount,reference])
  if(id) await audit(db,id,'treasury',kind,{reference,amount})
}

// Only a trusted, reconciled statement (operator) or the independent receipt reader calls this.
// Never accept a browser-supplied transaction hash as proof of purchase.
export async function record(db,org,proof,channel='statement'){
  const ref=movementReference(proof)
  const {orderId,amount,direction}=proof
  ensure(label(org)&&['in','refund'].includes(direction)&&(!orderId||uuid(orderId)))
  money(amount)
  const inserted=await one(db,`INSERT INTO movements(reference,org,amount,proof) VALUES($1,$2,$3,$4)
    ON CONFLICT DO NOTHING RETURNING reference`,[ref,org,amount,proof])
  if(!inserted){
    const prior=await one(db,'SELECT * FROM movements WHERE reference=$1 AND org=$2 FOR UPDATE',[ref,org])
    const same=prior&&['network','asset','from','to','amount','direction'].every(k=>prior.proof[k]===proof[k])
    ensure(same&&(!proof.orderId||!prior.proof.orderId||proof.orderId===prior.proof.orderId),
      '该笔流水与既有记录不一致',409)
    const applied=await one(db,"SELECT order_id FROM ledger WHERE reference=$1 AND kind IN ('settlement','refund')",[ref])
    if(applied)ensure(!proof.orderId||applied.order_id===proof.orderId,'流水已核销其他订单',409)
    // A complete statement can arrive before the payment callback. Only chain-verified
    // evidence can move this held entry onto the pending x402 order.
    if(!applied&&channel==='x402'){
      const result=await applyPayment(db,org,proof,ref,channel)
      ensure(result.kind==='settlement','待核流水不能自动归单',409)
      await post(db,org,orderId,'release',amount,ref)
      return result
    }
    ensure(applied||isDeepStrictEqual(proof,prior.proof),'该笔流水仍待核对',409)
    return {reference:ref,kind:'duplicate'}
  }
  return applyPayment(db,org,proof,ref,channel)
}

async function applyPayment(db,org,proof,ref,channel){
  const {orderId,amount,direction}=proof
  const found=orderId&&await one(db,'SELECT id FROM orders WHERE org=$1 AND id=$2',[org,orderId])
  const r=found?await lookup(db,{org},orderId,true):null
  const q=r?.quote.value, refund=direction==='refund'
  let kind='suspense'
  if(q&&q.network===proof.network&&q.asset===proof.asset&&r.state==='accepted'&&proof.network===network&&proof.asset===asset&&r.amount===amount&&
    getAddress(proof.from)===(refund?q.payTo:q.payer)&&getAddress(proof.to)===(refund?q.payer:q.payTo)){
    if(refund&&r.payment==='paid'&&proof.original===r.tx) kind='refund'
    if(!refund&&(
      (channel==='x402'&&r.rail==='x402'&&r.payment==='pending')||
      (r.rail==='invoice'&&r.payment==='due')||
      (r.rail==='direct'&&r.payment==='unpaid'&&!r.blocked&&!r.retired&&
        (channel==='review'||r.expires>new Date()))
    )) kind='settlement'
  }
  if(kind==='settlement')await db.query("UPDATE orders SET payment='paid',tx=$2 WHERE id=$1",[r.id,proof.transaction])
  if(kind==='refund')await db.query("UPDATE orders SET payment='refunded' WHERE id=$1",[r.id])
  await post(db,org,r?.id||null,kind,amount,ref)
  return {reference:ref,kind}
}

// A correction is an additional posting. Never edit the original statement row.
export async function allocate(db,org,reference,id,decision){
  ensure(uuid(id)&&label(decision))
  const m=await one(db,'SELECT * FROM movements WHERE org=$1 AND reference=$2 FOR UPDATE',[org,reference])
  ensure(m&&m.proof.direction==='in'&&!m.proof.orderId&&
    await one(db,"SELECT 1 FROM ledger WHERE reference=$1 AND kind='suspense'",[reference]),
    '只能认领原本无订单号的入账',409)
  const prior=await one(db,"SELECT order_id FROM ledger WHERE reference=$1 AND kind='release'",[reference])
  if(prior){
    ensure(prior.order_id===id,'已认领',409)
    return {kind:'duplicate'}
  }
  const r=await lookup(db,{org},id,true)
  ensure(r.rail!=='x402'&&r.accepted&&r.accepted<=m.created&&m.created<=r.expires,'原单时间或结算方式不匹配',409)
  const result=await applyPayment(db,org,{...m.proof,orderId:id},reference,'review')
  ensure(result.kind==='settlement','未通过收付款信息核对',409)
  await post(db,org,id,'release',m.amount,reference)
  await audit(db,id,'treasury','allocation-review',{reference,decision})
  return result
}

export async function statement(db,org,month){
  ensure(label(org)&&/^20\d\d-(0[1-9]|1[0-2])$/.test(month))
  const from=month+'-01T00:00:00Z'
  const rows=await db.query(`SELECT l.id,l.order_id AS "orderId",l.kind,l.amount,l.reference,l.created
    FROM ledger l LEFT JOIN orders o ON o.id=l.order_id LEFT JOIN movements m ON m.reference=l.reference
    WHERE l.org=$1 AND l.created>=$2::timestamptz AND l.created<$2::timestamptz+interval '1 month'
      AND coalesce(m.proof->>'network',o.quote->'value'->>'network')=$3
      AND coalesce(m.proof->>'asset',o.quote->'value'->>'asset')=$4
    ORDER BY l.id`,[org,from,network,asset])
  const totals={}
  for(const row of rows.rows)totals[row.kind]=String(BigInt(totals[row.kind]||0)+BigInt(row.amount))
  const {due}=await one(db,"SELECT coalesce(sum(amount),0) AS due FROM orders WHERE org=$1 AND payment='due' AND quote->'value'->>'network'=$2 AND quote->'value'->>'asset'=$3",[org,network,asset])
  return {org,month,network,asset,unit:'micro-'+settlement.symbol,totals,currentOutstanding:due,entries:rows.rows}
}

export async function voidInvoice(db,org,id){
  const r=await lookup(db,{org},id,true)
  if(r.state==='cancelled')return {status:r.state}
  ensure(r.payment==='due'&&r.rail==='invoice'&&
    !await one(db,"SELECT 1 FROM audit WHERE order_id=$1 AND event='pickup'",[id]),
    '只能撤销尚未取件的未结账单',409)
  await db.query("UPDATE orders SET state='cancelled',payment='unpaid' WHERE id=$1",[id])
  await post(db,org,id,'void',r.amount,'invoice:'+id)
  return {status:'cancelled'}
}
