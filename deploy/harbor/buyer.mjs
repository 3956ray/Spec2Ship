// Operator-only client. The API credential and treasury never enter the public build.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {fork} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {requestText} from './session.mjs'
import {getAddress,Wallet} from 'ethers'
import {config,local} from '../../scripts/commerce/local.mjs'
import {checkOffer,client,purchase,approvePayment} from '../../scripts/commerce/buyer.mjs'
import {ensure,uuid} from '../../src/commerce/proof.mjs'
import {baseReader} from '../../src/commerce/base.mjs'

const [cmd,id,path]=process.argv.slice(2)
const root='tmp/harbor-operator/'
const parse=async file=>JSON.parse(await readFile(file,'utf8'))
const save=async(file,val)=>{
  const content=Buffer.isBuffer(val)?val:Buffer.from(JSON.stringify(val,null,2)+'\n')
  try{await writeFile(file,content,{mode:0o600,flag:'wx',flush:true})}
  catch(e){if(e.code!=='EEXIST')throw e;ensure(content.equals(await readFile(file)),'Existing file differs.')}
}
const safe=url=>/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(url)
export async function code(){
  const {buyer}=await parse(root+'profile.json')
  ensure(safe(buyer.origin))
  const r=await fetch(buyer.origin+'/session/ticket',{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
    headers:{Authorization:'Bearer '+buyer.token}})
  ensure(r.status===200,'Session not available.')
  const value=await r.text()
  ensure(/^[a-f0-9]{64}$/.test(value))
  return value
}
async function order(id){
  ensure(uuid(id))
  const {buyer,pins}=await parse(root+'profile.json')
  const quote=await parse(root+id+'/quote.json')
  const q=quote.value
  ensure(safe(buyer.origin)&&q.id===id&&q.search&&q.search.source==='live')
  const {caseId,sku,requestId}=q
  const ctx={buyer,pins,sku,caseId,requestId,product:q.trust}
  checkOffer(quote,ctx)
  const {data}=await client(buyer.origin,buyer)('/orders/'+id+'/status')
  ensure(isDeepStrictEqual(quote,data.quote)&&data.order.status==='accepted','Check the original accepted quote.')
  return {...ctx,origin:buyer.origin,existing:quote,state:data.order}
}
async function main(){
  if(cmd==='init'){
    await mkdir(root,{recursive:true,mode:0o700})
    const op=Wallet.createRandom()
    const {merchant,treasury}=await config('public')
    await writeFile(root+'operator.key',op.privateKey,{mode:0o600,flag:'wx'})
    console.log(JSON.stringify({RP_TREASURY:treasury,RP_PAYEE:merchant,RP_OPERATOR_ADDRESS:op.address}))
    return
  }
  if(cmd==='pin'||cmd==='login'){
    const prior=cmd==='login'?await parse(root+'profile.json'):null
    const endpoint=prior?.buyer.origin??id
    ensure(safe(endpoint))
    const {merchant,treasury}=await config('public')
    const seller=getAddress(prior?.pins.seller??path)
    const op=new Wallet(await readFile(root+'operator.key','utf8'))
    const time=Date.now(),nonce=randomBytes(32).toString('hex')
    const sig=await op.signMessage(requestText(endpoint,time,nonce))
    const login=await fetch(endpoint+'/session/start',{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Harbor '+time+'.'+nonce+'.'+sig}})
    ensure(login.ok)
    const token=await login.text()
    ensure(/^[a-f0-9]{64}$/.test(token))
    const r=await fetch(endpoint+'/api/commerce',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(90000)})
    ensure(r.ok)
    const b=await r.json()
    ensure(b.org==='Harbor-Lab'&&b.role==='buyer'&&uuid(b.grantId))
    const profile={buyer:{origin:endpoint,org:b.org,id:b.grantId,token},pins:{merchant,treasury,seller}}
    if(prior) {
      ensure(isDeepStrictEqual(prior.pins,profile.pins)&&prior.buyer.id===b.grantId)
      return writeFile(root+'profile.json',JSON.stringify(profile),{mode:0o600})
    }
    return save(root+'profile.json',profile)
  }
  if(cmd==='ticket'){
    ensure(process.stdout.isTTY,'Use an interactive terminal for the one-time code.')
    console.log(await code())
    return
  }
  ensure(uuid(id))
  const dir=root+id+'/'
  if(cmd==='current'){
    const {current}=await import('../../scripts/commerce/monitor.mjs')
    const {origin,buyer,existing,pins}=await order(id)
    const {delivery}=await parse(dir+'manifest.json')
    const {value}=await current({origin,buyer,pin:pins.seller,history:root+'observed'},existing,delivery)
    console.log(JSON.stringify({state:value.state,monitor:value.monitor??null}))
    return
  }
  if(cmd==='sign'&&process.send){
    process.once('message',async required=>{
      try{
        const {origin,existing,state}=await order(id)
        ensure(state.payment==='unpaid'&&state.delivery==='locked')
        const headers=await approvePayment(existing,required,origin,await local('treasury.key'))
        process.send(headers,()=>process.disconnect())
      }catch{process.exitCode=1;process.disconnect()}
    })
    return
  }
  ensure(['pay','resume'].includes(cmd))
  if(cmd==='pay'){
    await mkdir(dir,{recursive:true,mode:0o700})
    const quote=await parse(path)
    ensure(quote.value.id===id)
    await save(dir+'quote.json',quote)
  }
  const ctx=await order(id)
  await purchase({...ctx,history:root+'observed',resume:cmd==='resume',
    remember:async()=>{},log:(event,data)=>console.log(JSON.stringify({event,...data})),
    approve:async({required})=>{
      await writeFile(dir+'authorization-started','1',{flag:'wx',mode:0o600,flush:true})
      return new Promise((resolve,reject)=>{
        const p=fork(fileURLToPath(import.meta.url),['sign',id],{env:{},silent:true,timeout:45000,execArgv:[]})
        p.once('error',reject)
        p.once('exit',()=>reject(Error('Approval failed. Check order before retrying.')))
        p.once('message',resolve)
        p.send(required)
      })
    },
    deliver:async(pack,proof,quote)=>{
      const r=await baseReader().inspect(quote.value,{hash:proof.transaction,nonce:proof.nonce})
      ensure(isDeepStrictEqual(r.proof,proof),'Independent Base Sepolia read failed. Resume the original order.')
      for(const ext of ['html','pdf'])await save(dir+ctx.sku+'.'+ext,Buffer.from(pack[ext],'base64'))
      for(const [name,value] of Object.entries({payment:proof,report:pack.report,manifest:pack.manifest}))await save(dir+name+'.json',value)
    }})
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(e=>{
  console.error('Operation incomplete.',e.code||e.name,e.status||'')
  process.exitCode=1
})
