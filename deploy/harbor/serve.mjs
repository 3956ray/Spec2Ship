import {assessmentRoutes} from '../../web/assessment-api.mjs'
import {feedRoute} from '../../web/feed-api.mjs'
import {registryRoute} from '../../web/registry-api.mjs'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {connect} from '../../src/commerce/db.mjs'
import {hostedRail} from './rail.mjs'
import {ticket,redeem} from '../../src/commerce/access.mjs'
import {ensure} from '../../src/commerce/proof.mjs'
import {commerceApi,startWorker} from '../../web/commerce-api.mjs'
import {startSession} from './session.mjs'
import {bootstrap} from './bootstrap.mjs'
import {initObserver,dispatch,path,publicHealth,validDispatch} from './observe.mjs'

const origin=process.env.RENDER_EXTERNAL_URL
ensure(/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin)&&process.env.RP_DATABASE_URL)
const host=new URL(origin).host
const store=connect({max:5})
const merchant=await bootstrap(store,process.env)
await initObserver(store)
const ctx={origin,store,merchant,rail:hostedRail(store,origin,merchant,process.env.RP_ISSUER_SEED)}
const assessments=assessmentRoutes(ctx)
ctx.assessments=assessments
const api=commerceApi(ctx)
const readFeed=feedRoute(store.pool)
const files=new Map()
for(const path of ['home.html','institution.html','assets/portal.css','assets/institution.js',
  'assessments.html','assets/assessments.css','assets/assessments.js',
  'feed.html','assets/feed.css','assets/feed.js',
  'registry.html','assets/registry.css','assets/registry.js','registry-evidence.json',
  'examples/guardian.html','examples/guardian.pdf','examples/rillo.html','examples/rillo.pdf']){
  const type={json:'application/json',html:'text/html; charset=utf-8',pdf:'application/pdf',js:'text/javascript',css:'text/css'}[path.split('.').pop()]
  let body=await readFile((path.startsWith('examples/')?'tmp/':'web/')+path)
  if(path==='home.html')body=Buffer.from(body.toString().replace('<!--CHECKOUT_PRICE-->',
    '<p>0.01 RPTEST per report · x402 on Meta Earth testnet</p>'))
  files.set('/'+path,{type,body})
}
files.set('/',files.get('/home.html'))
let next=0,limit=0
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  const end=(status,body='')=>{res.writeHead(status);res.end(body)}
  try{
    if(req.url==='/api/commerce/ready'&&req.method==='GET'){
      await store.pool.query('SELECT 1 FROM report_searches, report_issues LIMIT 0')
      res.setHeader('Content-Type','application/json')
      return end(200,'{"ready":true}')
    }
    if(req.headers.host!==host||req.headers['x-forwarded-proto']!=='https'||
        (req.headers.origin&&req.headers.origin!==origin))return end(403)
    const url=new URL(req.url,origin)
    if(url.origin!==origin||!req.url.startsWith('/')||url.pathname!==req.url.split('?')[0])return end(400)
    if(req.url===path){
      const slot=req.headers['x-observation-slot']
      if(req.method!=='POST'||req.headers.origin||!validDispatch(origin,slot,req.headers['x-observation-signature']))return end(403)
      void assessments.tick()
      await dispatch(store,merchant,Number(slot))
      return end(204)
    }
    if(req.url==='/api/assessments')return await assessments.status(req,res)
    if(req.url==='/api/feed')return await readFeed(req,res)
    if(req.url==='/api/registry')return await registryRoute(req,res)
    if(req.method==='GET'&&req.url==='/api/settlement'){
      res.setHeader('Content-Type','application/json')
      return end(200,JSON.stringify(await ctx.rail.describe()))
    }
    if(req.method==='GET'&&req.url==='/api/monitor/health'){
      res.setHeader('Content-Type','application/json')
      return end(200,JSON.stringify(await publicHealth(store.pool)))
    }
    const file=files.get(url.pathname)
    if(file&&['GET','HEAD'].includes(req.method)){
      res.setHeader('Content-Type',file.type)
      res.setHeader('Content-Length',file.body.length)
      if(!url.pathname.startsWith('/examples/'))res.setHeader('Content-Security-Policy',
        "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'")
      return end(200,req.method==='GET'?file.body:undefined)
    }
    // Exchange a short-lived one-time code in the request body, never in an access log.
    if(['/session/start','/session/ticket','/session/open'].includes(req.url)){
      if(Date.now()>next){limit=0;next=Date.now()+60000}
      if(++limit>40)return end(429)
      if(req.url==='/session/start'){
        if(req.method!=='POST'||req.headers.origin)return end(403)
        const key=await store.transaction(db=>startSession(db,origin,merchant.operator,req.headers.authorization))
        return end(200,key)
      }
      if(req.method!=='POST'||!/^Bearer [a-f0-9]{64}$/.test(req.headers.authorization||''))return end(401)
      const key=req.headers.authorization.slice(7)
      if(req.url==='/session/ticket'){
        if(req.headers.origin)return end(403)
        return end(200,await store.transaction(db=>ticket(db,key)))
      }
      if(req.headers.origin!==origin)return end(403)
      const cookie=await store.transaction(db=>redeem(db,key))
      res.setHeader('Set-Cookie','rp25='+cookie+'; Secure; HttpOnly; SameSite=Strict; Path=/api/commerce; Max-Age=1800')
      return end(204)
    }
    if(!/^\/(api\/commerce(?:\/|$)|v2\/status\/)/.test(url.pathname)||url.pathname==='/api/commerce/login')return end(404)
    if(!req.headers.authorization&&!req.headers.cookie){
      res.setHeader('Content-Type','application/json')
      return end(401,'{"error":"Sign in with your institution code."}')
    }
    await api(req,res)
  }catch(e){
    if(!res.headersSent)end(e.status===401||e.status===400?401:503)
    else res.end()
  }
})
startWorker(ctx)
setInterval(assessments.tick,30000).unref()
server.listen(Number(process.env.PORT),'0.0.0.0',()=>console.log('HARBOR demo ready. Public quote signer',merchant.signer.address))
process.once('SIGTERM',()=>server.close(async()=>{await store.close();process.exit(0)}))
