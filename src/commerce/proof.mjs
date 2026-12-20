import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {verifyMessage} from 'ethers'
import {readPairBundle,verifyPair} from '../../scripts/verify-pair.mjs'
import {receive} from '../../scripts/delivery/pair.mjs'

export const network='eip155:84532'
export const asset='0x036CbD53842c5426634e7929541eC2318f3dCF7e'
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export class CommerceError extends Error {
  constructor(status,message){super(message);this.status=status}
}
export function ensure(ok,message='请求字段不符合要求',status=400){
  if(!ok) throw new CommerceError(status,message)
}
export const label=s=>typeof s==='string' && /^[A-Za-z0-9_-]{1,48}$/.test(s)
export const uuid=s=>typeof s==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s)
export function money(s){
  ensure(typeof s==='string' && /^[1-9][0-9]{0,14}$/.test(s),'请输入正整数最小单位')
  return BigInt(s)
}
// Only objects built from our fixed schema. PostgreSQL jsonb may reorder properties.
function stable(o) {
  if(Array.isArray(o))return o.map(stable)
  if(o && typeof o==='object')return Object.fromEntries(Object.keys(o).sort().map(k=>[k,stable(o[k])]))
  return o
}
const text=(type,value)=>'Spec2Ship testnet / '+type+' / v1\n'+JSON.stringify(stable(value))
export const signEnvelope=async(type,value,wallet)=>({value,signature:await wallet.signMessage(text(type,value))})
export function authenticateEnvelope(type,envelope,pin){
  ensure(verifyMessage(text(type,envelope.value),envelope.signature)===pin,'签名与独立信任地址不匹配',409)
  return envelope.value
}
export const bind=(quote,nonce)=>text('authorize purchase',{quote,nonce})
export const contract=(trust,pdf)=>({...trust,pdfSha256:sha(pdf)})
export async function checkPair(html,pdf,trust) {
  const v=verifyPair(html,pdf,trust)
  ensure(v.revision===trust.revision && v.receiptDigest===trust.receiptDigest &&
    v.time==='within-window' && sha(pdf)===trust.pdfSha256,'签名文件已过期或版本不符',409)
  const bundle=readPairBundle(html)
  const data=JSON.parse(Buffer.from(bundle.data,'base64'))
  ensure(['spec2ship/protocol-pair/2','spec2ship/activity-pair/3'].includes(data.format),'未支持的报告版本',409)
  await receive(html,pdf,trust)
  return {...v,data,expires:bundle.receipt.message.expiresAt}
}
export function checkScope(q,model){
  if(!q.search)return
  const s=q.search,p=model.protocol
  ensure(uuid(s.searchId)&&s.sku===q.sku&&s.amount===q.amount&&s.subject===q.trust.subject&&
    s.subject===model.subject.value&&s.sku===model.protocolInput?.kind&&s.height===model.throughHeight&&
    s.asOf===p.cutoff&&s.records===p.rows.length&&['sample','live'].includes(s.source)&&
    (s.sku!=='guardian'||isDeepStrictEqual(s.hashes,p.rows.map(r=>r.txHash.toLowerCase()).sort())),
    'Signed report is outside the quoted scope.',409)
}
export async function verifyDelivery(pack,expectedQuote,pin){
  const q=authenticateEnvelope('quote',expectedQuote,pin)
  const m=pack.manifest
  const d=authenticateEnvelope('delivery',m.delivery,pin)
  const trust=d.trust??q.trust
  if(d.trust)ensure(Number.isSafeInteger(d.edition)&&d.edition>1&&
    ['subject','network','purpose'].every(k=>trust[k]===q.trust[k])&&trust.htmlSha256!==q.trust.htmlSha256,
    '更正件与原报告范围不一致',409)
  ensure(isDeepStrictEqual(m.quote,expectedQuote) && d.orderId===q.id && d.org===q.org && d.quoteSignature===expectedQuote.signature &&
    d.receiptDigest===trust.receiptDigest && m.receiptDigest===d.receiptDigest &&
    (d.payment==='paid' || (q.rail==='invoice' && d.payment==='due')),'取件凭据与原始报价不符',409)
  if(q.search){
    ensure(m.issuance,'Missing order certificate.',409)
    const issued=authenticateEnvelope('issuance',m.issuance,pin)
    ensure(issued.orderId===q.id&&issued.org===q.org&&issued.quoteSignature===expectedQuote.signature&&
      issued.searchId===q.search.searchId&&q.search.subject===trust.subject&&issued.subject===trust.subject&&
      issued.receiptDigest===trust.receiptDigest&&issued.htmlSha256===trust.htmlSha256&&issued.pdfSha256===trust.pdfSha256&&
      Date.parse(issued.issuedAt)>=Date.parse(q.createdAt),'Order certificate does not match.',409)
  }
  const html=Buffer.from(pack.html,'base64'),pdf=Buffer.from(pack.pdf,'base64')
  const check=await checkPair(html,pdf,trust)
  checkScope(q,check.data)
  if(pack.report!==undefined) ensure(JSON.stringify(stable(check.data))===JSON.stringify(stable(pack.report)),'结构化结果已改变',409)
  return check
}
