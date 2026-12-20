
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {connect} from '../../src/commerce/db.mjs'
import {ticket} from '../../src/commerce/access.mjs'
import {record,voidInvoice,statement,allocate} from '../../src/commerce/ledger.mjs'
import {verifyDelivery,ensure,label,uuid} from '../../src/commerce/proof.mjs'
import {baseReader} from '../../src/commerce/base.mjs'
import {basename} from '../delivery/pair.mjs'
import {root,config,save,setup,productPin} from './local.mjs'
import {context,operator,updateCommand} from './lifecycle.mjs'
import {current} from './monitor.mjs'
import {purchase,client,checkOffer} from './buyer.mjs'
import {treasury} from './treasury.mjs'

const [cmd,a,b,c]=process.argv.slice(2)
const port=Number(process.env.RP_PORT||4850)
const origin='http://127.0.0.1:'+port
const json=x=>JSON.stringify(x,null,2)+'\n'
const parse=async file=>JSON.parse(await readFile(file,'utf8'))
async function initPg(){
  ensure(!process.env.RP_DATABASE_URL,'配置外部数据库时无需初始化本地库')
  const dir=resolve(root,'pg')
  await mkdir(root,{mode:0o700,recursive:true})
  await readFile(join(dir,'PG_VERSION')).catch(e=>{
    if(e.code!=='ENOENT')throw e
    execFileSync('initdb',['-D',dir,'-U','rp_demo','-A','trust','--encoding=UTF8','--locale=C','--no-instructions'])
  })
  execFileSync('pg_ctl',['-D',dir,'-l',resolve(root,'pg.log'),'-o',
    `-k "${resolve(root)}" -c listen_addresses='' -p 55429`,'-w','start'],{stdio:'inherit'})
}
async function agent(){
  const buyer=await config('buyer')
  const resume=cmd==='resume'
  let existing=resume?await parse(a):undefined
  if(cmd==='pay-order'){
    ensure(uuid(a))
    const {data}=await client(origin,buyer)('/orders/'+a+'/status')
    ensure(data.quote?.value.id===a&&data.order.status==='accepted','只能支付本采购人已确认的订单')
    existing=data.quote
    if(existing.value.search){
      // A separate buyer approval, never a pin taken from the current server response.
      ensure(c,'Supply the saved signed quote after reviewing the order and subject.')
      const approved=await parse(c)
      ensure(isDeepStrictEqual(approved,existing),'Saved quote does not match this order.')
      const q=approved.value
      checkOffer(approved,{buyer,pins:await config('public'),product:q.trust,caseId:q.caseId,sku:q.sku,requestId:q.requestId})
      try{await save('approved-'+a,approved)}catch(e){
        if(e.code!=='EEXIST')throw e
        ensure(isDeepStrictEqual(await config('approved-'+a),approved),'Different approval already exists.')
      }
    }
  }
  const {caseId,sku,requestId}=existing?.value||{caseId:a,sku:b,requestId:'buy-'+b}
  ensure(label(caseId)&&['rillo','guardian'].includes(sku),'请传入案件号及 rillo 或 guardian')
  const dir=existing?(b||join(root,'received',existing.value.id)):(c||join(root,'received',a,b))
  await mkdir(dir,{recursive:true,mode:0o700})
  const log=(event,details)=>console.log(JSON.stringify({at:new Date(),event,...details}))
  const remember=async quote=>{
    if(resume)return
    const file=existing?'purchase-'+a:'purchase-'+a+'-'+b
    try{await save(file,quote)}catch(e){
      if(e.code!=='EEXIST')throw e
      ensure(isDeepStrictEqual(await config(file),quote),'本地已有同案的其他报价')
    }
  }
  async function deliver(pack,proof,quote){
    const name=quote.value.search?quote.value.sku:basename
    const outputs={
      [name+'.html']:Buffer.from(pack.html,'base64'),[name+'.pdf']:Buffer.from(pack.pdf,'base64'),
      'manifest.json':json(pack.manifest),'report.json':json(pack.report),'payment.json':json(proof),'quote.json':json(quote)}
    for(const [name,content] of Object.entries(outputs)){
      const path=join(dir,name)
      try{await writeFile(path,content,{flag:'wx',mode:0o600,flush:true})}
      catch(e){
        if(e.code!=='EEXIST')throw e
        ensure((await readFile(path)).equals(Buffer.from(content)),'本地文件内容已改变，请使用空目录重取')
      }
    }
  }
  await purchase({origin,caseId,sku,requestId,existing,resume,pins:await config('public'),history:join(root,'observed'),
    product:resume||existing?.value.search?existing.value.trust:existing?await productPin(sku,existing.value.trust.htmlSha256):await config('catalog-'+sku),
    buyer,approve:treasury,remember,log,deliver})
  console.log('交付目录',resolve(dir))
}
async function verify(){
  const path=name=>join(a,name)
  const manifest=await parse(path('manifest.json'))
  const quote=b?await parse(b):manifest.quote
  const optional=async name=>parse(path(name)).catch(e=>{if(e.code!=='ENOENT')throw e})
  const name=quote?.value?.search&&['guardian','rillo'].includes(quote.value.sku)?quote.value.sku:basename
  const pack={html:(await readFile(path(name+'.html'))).toString('base64'),
    pdf:(await readFile(path(name+'.pdf'))).toString('base64'),manifest,report:await optional('report.json')}
  const {data,...checked}=await verifyDelivery(pack,quote,(await config('public')).seller)
  if(cmd==='live-verify'){
    ensure(b,'在线核验需要独立保存的原单报价')
    const live=await current(await context(origin),quote,manifest.delivery)
    const decision=live.value.state==='active'?'manual-review':'reject-current-use'
    console.log(json({...checked,currentStatus:live.value.state,decision,status:live}))
    if(decision==='reject-current-use')process.exitCode=2
    return
  }
  const proof=await optional('payment.json')
  if(cmd==='recheck'){
    ensure(proof&&proof.transaction===manifest.delivery.value.reference)
    const res=await baseReader().inspect(quote.value,{hash:proof.transaction,nonce:proof.nonce})
    ensure(isDeepStrictEqual(res.proof,proof),'链上回执与付款文件不符')
    console.log('Base Sepolia 回执匹配',proof.transaction)
  }
  console.log(json(checked))
}
async function admin(store){
  if(cmd==='setup')return setup(store)
  if(cmd==='open'){
    ensure(['buyer','reader','finance'].includes(a))
    const grant=await config(a)
    const code=await store.transaction(db=>ticket(db,grant.token))
    execFileSync(process.platform==='darwin'?'open':'xdg-open',[origin+'/api/commerce/login?ticket='+code+(b==='en'?'&lang=en':'')])
    return {role:a,expiresIn:90}
  }
  if(cmd==='statement'){
    const {org,entries}=await parse(a)
    ensure(label(org)&&Array.isArray(entries)&&entries.length>0&&entries.length<=1000)
    return store.transaction(async db=>{
      const result=[]
      for(const entry of entries)result.push(await record(db,org,entry))
      return result
    })
  }
  if(cmd==='void')return store.transaction(db=>voidInvoice(db,a,b))
  if(cmd==='month')return store.transaction(db=>statement(db,a,b))
  if(cmd==='allocate'){
    const {org,reference,orderId,decision}=await parse(a)
    return store.transaction(db=>allocate(db,org,reference,orderId,decision))
  }
  if(cmd==='revoke'&&uuid(a))return {revoked:(await store.pool.query('UPDATE grants SET revoked=true WHERE id=$1',[a])).rowCount}
  if(['change','withdraw','pin-edition'].includes(cmd))return operator(store,cmd,a,b)
  if(cmd==='migrate'){await store.migrate();return {migrated:true}}
  throw Error('用法见 docs/risk-passport/commerce.md')
}
async function main(){
  ensure(Number.isInteger(port)&&port>1024&&port<65536)
  if(cmd==='db')return initPg()
  if(cmd==='start'){
    process.env.SPEC2SHIP_COMMERCE='1'
    process.argv[2]=String(port)
    await import('../../web/serve.mjs')
    console.log('机构采购',origin+'/institution.html')
    return
  }
  if(['agent','pay-order','resume'].includes(cmd))return agent()
  if(['verify','recheck','live-verify'].includes(cmd))return verify()
  if(['status','alerts','watch','read','renew','replacement'].includes(cmd)){
    console.log(json(await updateCommand(origin,cmd,a,b,c)))
    return
  }
  const store=connect()
  try{console.log(json(await admin(store)))}finally{await store.close()}
}
main().catch(e=>{console.error(e.code||e.name,e.message);process.exitCode=1})
