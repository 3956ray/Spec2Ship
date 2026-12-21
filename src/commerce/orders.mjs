import {hostedME} from './settlement.mjs'
import {reserve} from './search.mjs'
import {randomUUID} from 'node:crypto'
import {one,audit} from './db.mjs'
import {asset,network,checkPair,checkScope,ensure,money,label,uuid,signEnvelope,authenticateEnvelope} from './proof.mjs'
import {stock,lockSeries} from './versions.mjs'

export async function publishProduct(db,{org,sku,title,amount,html,pdf,trust}){
  ensure(label(org)&&label(sku)&&typeof title==='string'&&title.length>0&&title.length<=100)
  const digest=await stock(db,{html,pdf,trust})
  await db.query(`INSERT INTO catalog VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(org,sku) DO UPDATE SET digest=excluded.digest,title=excluded.title,amount=excluded.amount`,
    [org,sku,title,digest,money(amount)])
}
export function view(row,role){
  const q=row.quote.value
  const status=outdated(row)?'expired':row.state
  let delivery='locked'
  if(row.blocked||row.payment==='refunded'||(row.retired&&row.payment==='unpaid'))delivery='blocked'
  else if(['due','paid'].includes(row.payment))delivery=row.received?'received':'ready'
  const {id,caseId,sku,title,rail,amount,createdAt,expiresAt,trust}=q
  const order={network:q.network,asset:q.asset,id,caseId,sku,title,rail,amount,createdAt,expiresAt,status,payment:row.payment,delivery,
    tx:row.tx,reportId:trust.id,revision:trust.revision,edition:row.edition}
  if(role==='finance')return order
  return {...order,subject:trust.subject,...(q.search?{search:q.search}:{}),
    ...(role==='buyer'&&rail==='direct'?{payTo:q.payTo,payer:q.payer}:{})}
}
const outdated=r=>['quoted','accepted'].includes(r.state)&&r.payment==='unpaid'&&
  (r.retired||r.blocked||r.expires<=new Date())
const summary=`SELECT o.*,(a.blocked OR a.expires<=now() OR s.revoked) AS blocked,
  v.edition,v.root,v.generation,v.edition<>s.edition AS retired FROM orders o JOIN artifacts a ON o.digest=a.digest
  JOIN report_versions v ON v.digest=o.digest JOIN report_series s ON s.root=v.root`
export async function lookup(db,g,id,lock=false){
  ensure(uuid(id))
  if(lock){
    const head=await one(db,'SELECT digest FROM orders WHERE org=$1 AND id=$2',[g.org,id])
    ensure(head,'没有这笔订单',404)
    await lockSeries(db,head.digest)
  }
  const r=await one(db,summary+' WHERE o.org=$1 AND o.id=$2'+(lock?' FOR UPDATE OF o FOR SHARE OF a':''),[g.org,id])
  ensure(r,'没有这笔订单',404)
  return r
}
export async function board(db,g,offset=0){
  ensure(Number.isSafeInteger(offset)&&offset>=0&&offset<=1000000)
  const products=g.role==='buyer'?(await db.query(`SELECT c.sku,c.title,c.amount,a.trust->>'subject' AS subject,
    a.trust->>'id' AS "reportId",(a.trust->>'revision')::int AS revision,v.edition
    FROM catalog c JOIN artifacts a ON a.digest=c.digest JOIN report_versions v ON v.digest=c.digest
    WHERE c.org=$1 AND NOT a.blocked
      AND a.expires>now() ORDER BY c.sku`,[g.org])).rows:[]
  const orders=(await db.query(summary+' WHERE o.org=$1 ORDER BY o.created DESC,o.id LIMIT 100 OFFSET $2',[g.org,offset])).rows
  const entries=g.role==='finance'?(await db.query(`SELECT l.id,l.order_id AS "orderId",l.kind,l.amount,l.reference,l.created AS "createdAt",
    coalesce(m.proof->>'network',o.quote->'value'->>'network') AS network,
    coalesce(m.proof->>'asset',o.quote->'value'->>'asset') AS asset
    FROM ledger l LEFT JOIN orders o ON o.id=l.order_id LEFT JOIN movements m ON m.reference=l.reference
    WHERE l.org=$1 ORDER BY l.id DESC LIMIT 100 OFFSET $2`,[g.org,offset])).rows:[]
  return {network,org:g.org,role:g.role,grantId:g.id,products,orders:orders.map(r=>view(r,g.role)),entries,
    nextOffset:orders.length===100||entries.length===100?offset+100:null}
}
export async function quote(db,g,input,merchant){
  const {caseId,requestId,sku,rail,searchId}=input
  if(hostedME)ensure(rail==='x402','Only x402 on Meta Earth testnet is available.')
  const scoped=Object.hasOwn(input,'searchId')
  if(scoped)ensure(uuid(searchId),'Invalid search ID.')
  ensure(label(caseId)&&label(requestId)&&label(sku)&&['direct','invoice','x402'].includes(rail)&&Object.keys(input).length===(scoped?5:4))
  const args=[g.org,caseId,requestId]
  const prior=()=>one(db,summary+' WHERE o.org=$1 AND case_id=$2 AND request_id=$3',args)
  let r=await prior()
  if(!r){
    const p=scoped?await reserve(db,g,sku,searchId):await one(db,`SELECT c.*,a.trust,a.expires FROM catalog c JOIN artifacts a ON c.digest=a.digest
      WHERE org=$1 AND sku=$2 AND NOT blocked AND a.expires>now()+interval '5 minutes' FOR SHARE`,[g.org,sku])
    if(!p&&scoped){
      const recovered=await prior()
      ensure(recovered&&recovered.quote.value.network===network&&recovered.quote.value.asset===asset&&recovered.grant_id===g.id&&recovered.sku===sku&&recovered.rail===rail&&
        recovered.quote.value.search?.searchId===searchId,'Search expired or already used. Check your orders.',409)
      return {order:view(recovered,g.role),quote:recovered.quote}
    }
    ensure(p,'此版本未上架或即将过期',404)
    if(hostedME)ensure(p.search?.source==='live','Run a live testnet search before requesting an x402 quote.')
    const id=randomUUID(),createdAt=new Date().toISOString()
    const expiresAt=new Date(Math.min(Date.now()+15*60000,+g.expires,+p.expires-120000)).toISOString()
    const offer=await signEnvelope('quote',{id,org:g.org,grantId:g.id,caseId,requestId,sku,title:p.title,rail,
      ...(scoped?{search:p.search}:{}),trust:p.trust,network,asset,amount:p.amount,payer:g.payer,payTo:merchant.payTo,createdAt,expiresAt},merchant.signer)
    const saved=await one(db,`INSERT INTO orders(org,case_id,request_id,id,grant_id,sku,digest,rail,amount,quote,expires)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(org,case_id,request_id) DO NOTHING RETURNING id`,
      [...args,id,g.id,sku,p.digest,rail,p.amount,offer,expiresAt])
    if(saved)await audit(db,id,g.id,'quoted')
    r=await prior()
  }
  ensure(r.quote.value.network===network&&r.quote.value.asset===asset,'Settlement profile changed. Request a new quote.',409)
  ensure(r.grant_id===g.id&&r.sku===sku&&r.rail===rail&&r.quote.value.search?.searchId===searchId,'请求号已绑定其他采购内容',409)
  return {order:view(r,g.role),quote:r.quote}
}
export function authorizeOrder(r,g,pin){
  const q=authenticateEnvelope('quote',r.quote,pin)
  ensure(q.org===g.org && q.id===r.id && q.amount===r.amount && q.trust.htmlSha256===r.digest &&
    q.caseId===r.case_id&&q.requestId===r.request_id&&q.sku===r.sku&&q.network===network&&q.asset===asset&&
    q.grantId===g.id && g.id===r.grant_id && q.rail===r.rail && q.payer===g.payer,'采购授权不匹配',403)
  ensure(!r.blocked && !r.retired && r.expires>new Date() && Date.parse(q.expiresAt)>Date.now(),'报价已过期或报告已换版、撤回',409)
  ensure(money(r.amount)<=BigInt(g.ceiling),'超出单笔采购额度',403)
  return q
}
export async function checkStock(db,q){
  const a=await one(db,`SELECT html,pdf FROM artifacts WHERE digest=$1 AND NOT blocked AND expires>now() FOR SHARE`,
    [q.trust.htmlSha256])
  ensure(a,'报告已不可用',409)
  const v=await checkPair(a.html,a.pdf,q.trust)
  checkScope(q,v.data)
  return {...a,v}
}
// A correction has its own file digest, but the same right to download.
// Exclude superseded, unpaid offers; their authorization can no longer be used.
export function committed(db,org,caseId,root,generation){
  return one(db,`SELECT o.id,o.payment FROM orders o JOIN report_versions v ON v.digest=o.digest
    JOIN report_series s USING(root)
    WHERE o.org=$1 AND o.case_id=$2 AND v.root=$3 AND v.generation=$4 AND o.state='accepted'
    AND (o.payment IN ('paid','due','pending') OR
      (o.payment='unpaid' AND o.expires>now() AND v.edition=s.edition))
    ORDER BY o.payment IN ('due','paid') DESC,v.edition DESC,o.created LIMIT 1`,[org,caseId,root,generation])
}
export async function decide(db,g,id,action,merchant){
  ensure(['accept','cancel'].includes(action))
  // Serialize budget mutations per tenant, never hold this lock over payment I/O.
  const limits=await one(db,'SELECT * FROM tenants WHERE org=$1 FOR UPDATE',[g.org])
  const r=await lookup(db,g,id,true)
  ensure(r.grant_id===g.id,'仅原采购授权可办理',403)
  const state=action==='accept'?'accepted':'cancelled'
  if(r.state===state)return {order:view(r,g.role)}
  ensure(r.state==='quoted','订单已处理',409)
  if(state==='accepted'){
    const q=authorizeOrder(r,g,merchant.signer.address)
    // Concurrent renewal offers cannot create two commitments for the same case.
    const duplicate=r.edition>1&&await committed(db,g.org,r.case_id,r.root,r.generation)
    ensure(!duplicate,'本案新版已有采购订单，请使用原单',409)
    ensure(q.payTo===merchant.payTo,'报价收款人发生变化，请重新询价',409)
    if(q.search){
      const overlap=await one(db,`SELECT id FROM orders WHERE org=$1 AND case_id=$2 AND sku=$3
        AND state='accepted' AND (payment IN ('pending','paid','due') OR (payment='unpaid' AND expires>now()))
        AND quote->'value'->'search'->>'subject'=$4
        AND quote->'value'->'search'->>'source'=$5
        AND (quote->'value'->'search'->'hashes') IS NOT DISTINCT FROM $6::jsonb LIMIT 1`,
        [g.org,q.caseId,q.sku,q.trust.subject,q.search.source,q.search.hashes?JSON.stringify(q.search.hashes):null])
      ensure(!overlap,'Already ordered for this case. Open the existing order.',409)
    }
    await checkStock(db,q)
    const totals=await one(db,`SELECT
      coalesce(sum(amount) FILTER(WHERE accepted >= date_trunc('day',now(),'UTC')
        AND (payment<>'unpaid' OR expires>now())),0) AS spent,
      coalesce(sum(amount) FILTER(WHERE payment='due'),0) AS due
      FROM orders WHERE org=$1 AND state='accepted'
        AND quote->'value'->>'network'=$2 AND quote->'value'->>'asset'=$3`,[g.org,network,asset])
    ensure(BigInt(totals.spent)+money(r.amount)<=BigInt(limits.daily_limit),'超过当日采购预算',409)
    if(r.rail==='invoice'){
      ensure(BigInt(totals.due)+money(r.amount)<=BigInt(limits.invoice_limit),'未结账单已达上限',409)
      await db.query("INSERT INTO ledger(org,order_id,kind,amount,reference) VALUES($1,$2,'invoice',$3,$4)",
        [g.org,id,r.amount,'invoice:'+id])
      r.payment='due'
    }
  }
  await db.query(`UPDATE orders SET state=$2,payment=$3,accepted=CASE WHEN $2='accepted' THEN now() END WHERE id=$1`,
    [id,state,r.payment])
  await audit(db,id,g.id,state)
  return {order:view({...r,state},g.role)}
}
export async function entitlement(db,g,id,merchant){
  const r=await lookup(db,g,id,true)
  ensure(['buyer','reader'].includes(g.role)&&['due','paid'].includes(r.payment),'此订单尚不可取件',409)
  const q=authenticateEnvelope('quote',r.quote,merchant.signer.address)
  ensure(q.org===g.org&&q.id===r.id&&q.trust.htmlSha256===r.digest,'订单与报告不符',409)
  return r
}
export async function ownedVersion(db,digest,edition){
  const row=await one(db,`SELECT e.*,a.trust,a.blocked,a.expires,s.revoked FROM report_versions o
    JOIN report_versions e USING(root,generation) JOIN artifacts a ON a.digest=e.digest
    JOIN report_series s ON s.root=o.root
    WHERE o.digest=$1 AND e.edition>=o.edition AND ($2::int IS NULL OR e.edition=$2)
    ORDER BY e.edition DESC LIMIT 1`,[digest,edition])
  ensure(row,'原订单未包含该版本',409)
  return row
}
export async function pickup(db,g,id,merchant,edition){
  const r=await entitlement(db,g,id,merchant)
  const q=r.quote.value
  let trust=q.trust,correction={}
  if(edition!==undefined){
    ensure(Number.isSafeInteger(edition)&&edition>1)
    const included=await ownedVersion(db,r.digest,null)
    ensure(!included.revoked&&included.digest!==r.digest&&included.edition===edition,'请刷新更正版本',409)
    trust=included.trust
    correction={edition,trust}
  }else ensure(!r.blocked,'此报告已不可取件',409)
  const {html,pdf,v}=await checkStock(db,{...q,trust})
  // The quote pins the two prepared files. Only an entitled, verified pickup
  // can issue a customer certificate. Re-downloads reuse the exact original.
  let issuance
  if(q.search){
    const existing=await one(db,'SELECT certificate FROM report_issues WHERE order_id=$1 AND digest=$2',[id,trust.htmlSha256])
    if(existing)issuance=existing.certificate
    else {
      issuance=await signEnvelope('issuance',{orderId:id,org:g.org,quoteSignature:r.quote.signature,
        searchId:q.search.searchId,subject:trust.subject,receiptDigest:v.receiptDigest,
        htmlSha256:trust.htmlSha256,pdfSha256:trust.pdfSha256,issuedAt:new Date().toISOString()},merchant.signer)
      await db.query('INSERT INTO report_issues(order_id,digest,certificate) VALUES($1,$2,$3)',[id,trust.htmlSha256,issuance])
      await audit(db,id,g.id,'issued',{digest:v.receiptDigest})
    }
    authenticateEnvelope('issuance',issuance,merchant.signer.address)
  }
  const delivery=await signEnvelope('delivery',{orderId:id,org:g.org,quoteSignature:r.quote.signature,
    receiptDigest:v.receiptDigest,payment:r.payment,reference:r.tx,...correction},merchant.signer)
  await audit(db,id,g.id,'pickup',{digest:v.receiptDigest})
  return {html:html.toString('base64'),pdf:pdf.toString('base64'),manifest:{receiptDigest:v.receiptDigest,
    quote:r.quote,delivery,...(issuance?{issuance}:{})},report:v.data,verified:true}
}
export async function acknowledge(db,g,id,digest){
  const row=await lookup(db,g,id,true)
  const v=await ownedVersion(db,row.digest,null)
  ensure(['due','paid'].includes(row.payment)&&!v.revoked&&!v.blocked&&v.expires>new Date()&&digest===v.trust.receiptDigest&&
    await one(db,"SELECT 1 FROM audit WHERE order_id=$1 AND actor=$2 AND event='pickup' AND detail->>'digest'=$3",[id,g.id,digest]),
    '请先取回并核对此版报告',409)
  if(!await one(db,"SELECT 1 FROM audit WHERE order_id=$1 AND event='acknowledged' AND detail->>'digest'=$2",[id,digest])){
    await db.query('UPDATE orders SET received=coalesce(received,now()) WHERE id=$1',[id])
    await audit(db,id,g.id,'acknowledged',{digest})
  }
  return {received:true}
}
