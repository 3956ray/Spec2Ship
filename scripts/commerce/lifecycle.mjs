import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {basename} from '../delivery/pair.mjs'
import {authenticateEnvelope,ensure,uuid} from '../../src/commerce/proof.mjs'
import {publishChange} from '../../src/commerce/versions.mjs'
import {root,config,merchant,save} from './local.mjs'
import {client} from './buyer.mjs'
import {current,corrected,watch,inbox} from './monitor.mjs'

const parse=async file=>JSON.parse(await readFile(file,'utf8'))
export async function context(origin){
  return {origin,pin:(await config('public')).seller,buyer:await config('buyer'),history:join(root,'observed')}
}
export async function updateCommand(origin,cmd,a,b,c){
  const ctx=await context(origin)
  const post=client(origin,ctx.buyer)
  if(cmd==='alerts')return inbox(ctx)
  if(cmd==='watch')return watch(ctx,v=>console.log(JSON.stringify(v)))
  if(cmd==='read'){
    ensure(uuid(a))
    return (await post('/alerts/'+a+'/ack')).data
  }
  const offer=await parse(a)
  if(cmd==='status')return current(ctx,offer)
  if(cmd==='renew'){
    const {value:v}=await current(ctx,offer)
    ensure(v.canPurchase&&['invoice','direct','x402'].includes(b)&&uuid(c),'需要可购新版、结算渠道和固定请求号')
    const {data}=await post('/orders/'+v.orderId+'/renew',{edition:v.latestEdition,rail:b,requestId:c})
    const q=authenticateEnvelope('quote',data.quote,ctx.pin)
    ensure(q.amount===v.latestAmount&&q.trust.htmlSha256===v.latestTrust.htmlSha256&&
      q.caseId===offer.value.caseId&&q.org===ctx.buyer.org&&q.requestId===c&&q.rail===b,'新版报价不符',409)
    return data
  }
  ensure(cmd==='replacement'&&b,'请指定更正版保存目录')
  return corrected(ctx,post,offer,async pack=>{
    await mkdir(b,{mode:0o700,recursive:true})
    const files={[basename+'.html']:Buffer.from(pack.html,'base64'),[basename+'.pdf']:Buffer.from(pack.pdf,'base64'),
      'report.json':pack.report,'manifest.json':pack.manifest,'quote.json':offer}
    for(const [name,value] of Object.entries(files)){
      const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value,null,2)+'\n')
      const path=join(b,name)
      try{await writeFile(path,bytes,{flag:'wx',mode:0o600,flush:true})}
      catch(e){
        if(e.code!=='EEXIST')throw e
        ensure((await readFile(path)).equals(bytes),'请将更正件写入独立目录')
      }
    }
  })
}
export async function operator(store,cmd,a,b){
  if(cmd==='pin-edition'){
    // Reader-supplied trust is independent of the shop and of the HTML being purchased.
    const trust=await parse(b)
    ensure(['rillo','guardian'].includes(a)&&/^[a-f0-9]{64}$/.test(trust.htmlSha256)&&
      ['issuer','id','network','subject','revision','receiptDigest','purpose'].every(k=>trust[k]))
    const original=await config('catalog-'+a)
    ensure(['network','subject','purpose'].every(k=>trust[k]===original[k]))
    await save('catalog-'+a+'-'+trust.htmlSha256,trust)
    return {sku:a,id:trust.id}
  }
  const input=cmd==='withdraw'?{expected:a,kind:'revoked',reason:b||'签发方已撤销此系列报告'}:await parse(a)
  const {expected,kind,reason}=input
  const pair=kind==='revoked'?undefined:{
    html:await readFile(input.html),pdf:await readFile(input.pdf),trust:await parse(input.trust)}
  const signer=await merchant()
  return store.transaction(db=>publishChange(db,signer,{expected,kind,reason,pair}))
}
