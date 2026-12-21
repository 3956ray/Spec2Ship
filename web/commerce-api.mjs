
import {inbox} from '../src/feed/store.mjs'
import {hostedME} from '../src/commerce/settlement.mjs'
import {ensure,CommerceError} from '../src/commerce/proof.mjs'
import {principal,redeem} from '../src/commerce/access.mjs'
import {board,quote,decide,pickup,acknowledge,lookup,view} from '../src/commerce/orders.mjs'
import {pay,paymentStatus,reconcile,work} from '../src/commerce/x402.mjs'
import {alerts,markRead} from '../src/commerce/alerts.mjs'
import {reportStatus,renew} from '../src/commerce/status.mjs'
import {searches} from '../src/commerce/search.mjs'
import {watchers} from './commerce-watch.mjs'

async function json(req){
  ensure(req.headers['content-type']?.split(';')[0]==='application/json','请使用 JSON',415)
  const chunks=[]
  let n=0
  for await(const chunk of req){
    n+=chunk.length
    ensure(n<=4096,'请求过长',413)
    chunks.push(chunk)
  }
  let body
  try{body=JSON.parse(Buffer.concat(chunks))}catch{}
  ensure(body&&typeof body==='object'&&!Array.isArray(body))
  return body
}
export function commerceApi(ctx){
  const {store,merchant,origin}=ctx
  const search=searches(ctx.preparation)
  const watch=watchers(store,ctx.watchInterval)
  const viewers=['buyer','reader']
  let inflight=0
  async function handle(req,res){
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    const send=(body,status=200,headers={})=>{
      res.writeHead(status,headers)
      res.end(JSON.stringify(body))
    }
    try{
      const url=new URL(req.url,origin)
      ensure(origin===new URL(origin).protocol+'//'+req.headers.host&&url.origin===origin&&
        (!req.headers.origin||req.headers.origin===origin),'仅支持同源访问',403)
      const path=url.pathname
      if(inflight>=64)return send({error:'当前请求较多，请用原单重试'},429,{'Retry-After':'3'})
      if(path!=='/api/commerce/watch'){
        inflight++
        res.once('close',()=>{inflight--})
      }
      if(req.method==='GET'&&path==='/api/commerce/ready'){
        await store.pool.query('SELECT 1 FROM report_searches, report_issues LIMIT 0')
        return send({ready:true})
      }
      if(path==='/api/commerce/login'&&req.method==='GET'){
        const key=await store.transaction(db=>redeem(db,url.searchParams.get('ticket')))
        res.writeHead(303,{'Set-Cookie':'rp25='+key+'; HttpOnly; SameSite=Strict; Path=/api/commerce; Max-Age=1800',
          Location:url.searchParams.get('lang')==='en'?'/institution.html':'/commerce.html'})
        res.end()
        return
      }
      const bearer=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
      const token=bearer||req.headers.cookie?.match(/(?:^|;\s*)rp25=([a-f0-9]{64})\b/)?.[1]
      const run=(roles,action)=>store.transaction(async db=>{
        const g=await principal(db,token,roles)
        const scope=req.headers['x-rp-grant']
        ensure(scope===undefined||scope===g.id,'Your institutional session changed. Refresh to continue.',401)
        return action(db,g)
      })
      if(req.method==='GET'){
        if(hostedME&&path==='/api/commerce/assessments')return send(await ctx.assessments.report(run,url.searchParams.get('id')))
        if(hostedME&&path==='/api/commerce/registry-alerts')return send(await run(viewers,(db,g)=>inbox(db,g,merchant,null,url.searchParams.get('scope')==='public-report')))
        if(path==='/api/commerce/alerts')return send(await run(viewers,(db,g)=>alerts(db,g,merchant)))
        if(path==='/api/commerce/watch'){
          await run(viewers,()=>true)
          return watch(res,token)
        }
        const current=path.match(/^\/v2\/status\/([0-9a-f-]+)$/)
        if(current){
          ensure(bearer,'请使用机构授权',401)
          const nonce=url.searchParams.get('nonce')
          const edition=url.searchParams.has('edition')?Number(url.searchParams.get('edition')):undefined
          return send(await run(viewers,(db,g)=>reportStatus(db,g,current[1],merchant,{nonce,edition})))
        }
      }
      if(req.method==='GET'&&path==='/api/commerce'){
        send(await run(undefined,(db,g)=>board(db,g,Number(url.searchParams.get('offset')))))
        return
      }
      ensure(req.method==='POST','请求方法错误',405)
      ensure(bearer||req.headers.origin===origin,'请从当前工作台发起操作',403)
      const body=await json(req)
      if(hostedME&&path==='/api/commerce/registry-alerts')return send(await run(viewers,(db,g)=>inbox(db,g,merchant,body)))
      if(path==='/api/commerce/search')return send(await search(run,body))
      if(path==='/api/commerce/quotes'){
        send(await run(['buyer'],(db,g)=>quote(db,g,body,merchant)))
        return
      }
      const notice=path.match(/^\/api\/commerce\/alerts\/([0-9a-f-]+)\/ack$/)
      if(notice)return send(await run(viewers,(db,g)=>markRead(db,g,notice[1])))
      const match=path.match(/^\/api\/commerce\/orders\/([0-9a-f-]+)\/(accept|cancel|pay|pickup|ack|status|sync|report-status|replacement|renew)$/)
      ensure(match,'订单入口不存在',404)
      const [,id,action]=match
      if(action==='report-status')return send(await run(viewers,(db,g)=>reportStatus(db,g,id,merchant,body)))
      if(action==='renew')return send(await run(['buyer'],(db,g)=>renew(db,g,id,merchant,body)))
      if(action==='replacement'){
        ensure(Number.isSafeInteger(body.edition))
        return send(await run(viewers,(db,g)=>pickup(db,g,id,merchant,body.edition)))
      }
      if(action==='pay'||action==='sync'){
        ensure(bearer,'请通过机构付款端操作',403)
        if(action==='sync'){
          const prev=await paymentStatus(store,token,id)
          if(prev.status===202)await reconcile(store,ctx.rail.chain,id)
        }
        const r=action==='pay'?await pay(ctx,token,id,req.headers['payment-signature'],req.headers['rp-order-signature']):
          await paymentStatus(store,token,id)
        send(r.body,r.status,r.headers)
      }else if(action==='status'){
        send(await run(undefined,async(db,g)=>{
          const r=await lookup(db,g,id)
          return {order:view(r,g.role),...(r.grant_id===g.id?{quote:r.quote}:{})}
        }))
      }else if(action==='pickup'||action==='ack'){
        send(await run(['reader','buyer'],(db,g)=>action==='pickup'?pickup(db,g,id,merchant):acknowledge(db,g,id,body.receiptDigest)))
      }else send(await run(['buyer'],(db,g)=>decide(db,g,id,action,merchant)))
    }catch(err){
      if(err instanceof CommerceError)send({error:err.message},err.status)
      else{
        console.error('Commerce request failed',err.code||err.name)
        send({error:'服务暂时不可用，请用原订单重试'},503,{'Retry-After':'5'})
      }
    }
  }
  return handle
}
export function startWorker({store,rail}){
  let busy=false
  const timer=setInterval(async()=>{
    if(busy)return
    busy=true
    try{
      const jobs=await work(store,rail.chain)
      await store.pool.query(`DELETE FROM report_searches WHERE id IN
        (SELECT id FROM report_searches WHERE expires<=now() ORDER BY expires LIMIT 50 FOR UPDATE SKIP LOCKED)`)
      if(jobs.some(j=>j.status==='rejected'))console.warn('A settlement still requires reconciliation')
    }catch(e){console.error('Reconciliation delayed',e.code||e.name)}
    finally{busy=false}
  },5000)
  timer.unref()
  return timer
}
