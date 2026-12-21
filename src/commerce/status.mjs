import {isDeepStrictEqual} from 'node:util'
import {one} from './db.mjs'
import {entitlement,ownedVersion,quote,committed} from './orders.mjs'
import {lockSeries,checkedChange} from './versions.mjs'
import {authenticateEnvelope,ensure,signEnvelope,uuid} from './proof.mjs'

const validEdition=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647
const live=v=>!v.blocked&&v.expires>new Date()
const states=['active','superseded','expired','revoked','unverified']

async function describe(db,g,id,merchant,edition){
  const order=await entitlement(db,g,id,merchant)
  const s=await lockSeries(db,order.digest)
  const target=await ownedVersion(db,order.digest,edition??s.requested)
  const included=await ownedVersion(db,order.digest,null)
  const head=await one(db,`SELECT v.*,a.trust,a.expires,a.blocked,c.amount FROM report_versions v
    JOIN artifacts a USING(digest) LEFT JOIN catalog c ON c.digest=v.digest AND c.org=$3 AND c.sku=$4
    WHERE v.root=$1 AND v.edition=$2`,[s.root,s.edition,g.org,order.sku])
  const seq=s.edition+Number(s.revoked)
  const last=await one(db,'SELECT * FROM report_events WHERE root=$1 AND seq=$2',[s.root,seq])
  const event=last&&checkedChange(last,merchant.signer.address)
  ensure((seq===1||event||s.revoked&&s.edition===1)&&
    (!event||(s.revoked?event.kind==='revoked':isDeepStrictEqual(event.latest,head.trust))),
    '版本变更记录不完整',409)
  const other=await committed(db,g.org,order.case_id,s.root,head.generation)
  const purchased=other&&['paid','due'].includes(other.payment)
  const state=s.revoked?'revoked':target.edition<s.edition?'superseded':
    target.blocked?'unverified':!live(target)?'expired':'active'
  const available=!s.revoked&&live(head)&&head.generation!==s.generation
  const canPurchase=Boolean(available&&!other&&head.amount&&+head.expires>Date.now()+300000)
  const monitor=!s.revoked&&await one(db,`SELECT protocol,height,checked AS "checkedAt",changed AS "lastChangeAt",
    CASE WHEN NOT enabled THEN 'paused' WHEN failures>0 THEN 'retrying'
    WHEN coalesce(checked,due)<now()-interval '5 minutes' THEN 'stale'
    WHEN behind THEN 'catching-up' ELSE 'watching' END AS state FROM report_monitors WHERE root=$1`,[s.root])
  return {order,target,head,value:{
    ...(monitor?{monitor:{...monitor,checkedAt:monitor.checkedAt?.toISOString()??null,
      lastChangeAt:monitor.lastChangeAt?.toISOString()??null}}:{}),
    orderId:id,org:g.org,quoteSignature:order.quote.signature,authority:merchant.signer.address,
    root:s.root,seq,state,edition:target.edition,latestEdition:s.edition,originalAvailable:!order.blocked,
    trust:target.trust,latestTrust:s.revoked?null:head.trust,expiresAt:target.expires.toISOString(),
    score:target.facts.score,latestScore:s.revoked?null:head.facts.score,
    throughHeight:target.facts.height,latestHeight:head.facts.height,
    reason:state==='expired'?'报告已过有效期':state==='unverified'?'报告状态待核实':
      event?.reason??(s.revoked?'报告已停用':'已核对本次购买的报告版本'),
    includedEdition:!s.revoked&&included.edition>target.edition&&live(included)?included.edition:null,
    ownedOrderId:available&&purchased?other.id:null,
    processingOrderId:available&&!purchased?other?.id??null:null,canPurchase,latestAmount:canPurchase?head.amount:null
  }}
}

export async function reportStatus(db,g,id,merchant,{nonce,edition}){
  ensure(uuid(nonce)&&(edition===undefined||validEdition(edition)),'请提供新的查询标识及有效版次')
  const {value,target}=await describe(db,g,id,merchant,edition)
  const now=Date.now()
  const deadline=value.state==='active'?Math.min(+target.expires,now+30000):now+30000
  ensure(deadline>now,'请重新核对状态',409)
  return signEnvelope('report status',{...value,nonce,asOf:new Date(now).toISOString(),
    validThrough:new Date(deadline).toISOString()},merchant.signer)
}

// A valid signature on a saved file never substitutes for this fresh, order-bound answer.
export function verifyStatus(envelope,{pin,offer,nonce,now=Date.now(),prior,delivery}){
  const q=authenticateEnvelope('quote',offer,pin)
  const d=delivery&&authenticateEnvelope('delivery',delivery,pin)
  const v=authenticateEnvelope('report status',envelope,pin)
  const issued=Date.parse(v.asOf),end=Date.parse(v.validThrough)
  ensure(uuid(nonce)&&v.nonce===nonce&&v.orderId===q.id&&v.org===q.org&&v.authority===pin&&
    v.quoteSignature===offer.signature&&(!d||d.orderId===q.id&&d.quoteSignature===offer.signature)&&
    isDeepStrictEqual(v.trust,d?.trust??q.trust)&&(!d?.trust||d.edition===v.edition)&&
    states.includes(v.state)&&validEdition(v.edition)&&validEdition(v.latestEdition)&&v.latestEdition>=v.edition&&
    v.seq===v.latestEdition+Number(v.state==='revoked'),'状态与本次查询或原件不匹配',409)
  ensure(issued<=now+2000&&end>now&&end>issued&&end-issued<=30000&&
    (v.state!=='active'||(end<=Date.parse(v.expiresAt)&&v.edition===v.latestEdition&&isDeepStrictEqual(v.trust,v.latestTrust))),
    '实时状态已过期或时间异常',409)
  if(prior)ensure(prior.root===v.root&&prior.seq<=v.seq&&
    (prior.state!=='revoked'||v.state==='revoked'),'报告状态版本回退',409)
  return v
}

export async function renew(db,g,id,merchant,input){
  const {edition,requestId,rail}=input
  ensure(g.role==='buyer'&&validEdition(edition)&&Object.keys(input).length===3)
  const {value,order,head}=await describe(db,g,id,merchant)
  ensure(value.canPurchase&&value.latestEdition===edition,'新版已购买、不可售或已变化，请刷新',409)
  const offer=await quote(db,g,{sku:order.sku,caseId:order.case_id,requestId,rail},merchant)
  ensure(offer.quote.value.trust.htmlSha256===head.digest&&offer.order.amount===value.latestAmount,
    '报价与所选版本不符',409)
  const existing=await one(db,'SELECT original FROM renewals WHERE order_id=$1',[offer.order.id])
  ensure(!existing||existing.original===id,'请求号已关联其他原单',409)
  await db.query('INSERT INTO renewals VALUES($1,$2) ON CONFLICT DO NOTHING',[offer.order.id,id])
  return offer
}
