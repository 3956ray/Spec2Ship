import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {Wallet} from 'ethers'
import {snapshot} from '../scripts/protocol/samples.mjs'
import {collection} from '../src/passport/protocol/index.mjs'
import {demoPair} from '../scripts/delivery/pair.mjs'
import {connect} from '../src/commerce/db.mjs'
import {allow,principal} from '../src/commerce/access.mjs'
import {publishProduct,quote,decide} from '../src/commerce/orders.mjs'
import {publishChange} from '../src/commerce/versions.mjs'
import {examples} from '../web/examples.mjs'
import {commerceApi} from '../web/commerce-api.mjs'
import {sha} from '../src/commerce/proof.mjs'
import {client} from '../scripts/commerce/buyer.mjs'

// Synthetic deltas on an archived testnet input, never submitted to a public chain.
// Test the recomputed score. No score or grade override in the publication API.
export async function sample({delta=0,error=false,guardian=false,print=false,lastOnly=false}={}){
  const s=await snapshot(guardian?'guardian':'agent')
  if(lastOnly)s.requests=s.requests.slice(-1)
  if(error)s.records[12].error='synthetic ordinary failure'
  if(delta){
    const source=JSON.parse(Buffer.from(s.evidence,'base64'))
    const r=s.report
    r.throughHeight+=delta
    source.coverage.throughHeight=r.coverage.throughHeight=source.discovery.snapshot.height=r.throughHeight
    r.cutoffTime=source.discovery.snapshot.time=new Date(Date.parse(r.cutoffTime)+10000*delta).toISOString()
    const bytes=Buffer.from(JSON.stringify(source))
    s.evidence=bytes.toString('base64')
    r.sources[0].sha256=sha(bytes)
  }
  return demoPair(collection(s),{},print?undefined:async()=>Buffer.from('%PDF-synthetic test fixture'))
}
export async function lab(t,{print=false,guardian=false,initialPair}={}){
  const schema='rp25_test_'+randomUUID().replaceAll('-','')
  const a=connect({schema}),b=connect({schema})
  const merchant={signer:Wallet.createRandom(),payTo:Wallet.createRandom().address}
  const org=randomUUID(),payer=Wallet.createRandom().address
  const example=examples()
  let handler
  const server=createServer(async(req,res)=>{
    if(await example(req,res,req.url))return
    const name=req.url.slice(1)
    if(['institution.html','home.html','assets/portal.css','assets/institution.js','commerce.html','assets/commerce.css','assets/commerce.js','assets/updates.js'].includes(name)){
      res.setHeader('Content-Type',({'html':'text/html','css':'text/css','js':'application/javascript'})[name.split('.').at(-1)]+'; charset=utf-8')
      return res.end(await readFile('web/'+name))
    }
    return handler(req,res)
  })
  async function close(){
    server.closeAllConnections()
    server.close()
    await b.close()
    assert.match(schema,/^rp25_test_[0-9a-f]{32}$/)
    try{await a.pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')}finally{await a.close()}
  }
  t.after(close)
  await Promise.all([a.migrate(),b.migrate()])
  await once(server.listen(0,'127.0.0.1'),'listening')
  const origin='http://127.0.0.1:'+server.address().port
  handler=commerceApi({store:a,merchant,origin,watchInterval:80})
  const grant=(role,tenant=org)=>a.transaction(db=>allow(db,tenant,role,payer))
  const buyer=await grant('buyer'),reader=await grant('reader'),finance=await grant('finance'),other=await grant('buyer',randomUUID())
  const pair=initialPair??await sample({print,guardian}),sku=guardian?'guardian':'rillo',caseId='DEMO-26'
  await a.transaction(db=>publishProduct(db,{org,sku,title:guardian?'ME Guardian 付款核对 · 测试网':'Rillo 借款行为报告 · 模拟演练',amount:'10000',...pair}))
  const run=(fn,who=buyer)=>b.transaction(async db=>fn(db,await principal(db,who.token)))
  const offer=async(rail='invoice')=>(await run((db,g)=>quote(db,g,{sku,caseId,rail,requestId:randomUUID()},merchant))).quote
  const accept=id=>run((db,g)=>decide(db,g,id,'accept',merchant))
  const original=await offer()
  const id=original.value.id
  await accept(id)
  const change=(kind,expected,next,reason='测试数据更新')=>b.transaction(db=>publishChange(db,merchant,{kind,expected,pair:next,reason}))
  const ctx={origin,buyer,pin:merchant.signer.address}
  const post=client(origin,buyer),path='/orders/'+id+'/'
  const request=(route,who=buyer)=>fetch(origin+route,{headers:{Authorization:'Bearer '+who.token},signal:AbortSignal.timeout(5000)})
  return {a,b,pair,root:pair.trust.htmlSha256,merchant,org,buyer,reader,finance,other,run,offer,accept,
    change,original,id,ctx,post,path,request,origin}
}
