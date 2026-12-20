
import {isDeepStrictEqual} from 'node:util'
import {fork} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {config,local,productPin} from './local.mjs'
import {approvePayment,checkOffer,client} from './buyer.mjs'
import {ensure,uuid} from '../../src/commerce/proof.mjs'

// Test-only signing boundary. The buyer gets an order-bound signature over IPC, never a key.
export function treasury(input,{cwd=process.cwd(),port=process.env.RP_PORT||'4850'}={}){
  return new Promise((resolve,reject)=>{
    const child=fork(fileURLToPath(import.meta.url),['sign'],{execArgv:[],silent:true,timeout:30000,
      cwd,env:{RP_PORT:String(port)}})
    child.once('error',reject)
    child.once('exit',()=>reject(Error('独立付款端未批准本次授权')))
    child.once('message',resolve)
    child.send(input)
  })
}
if(process.argv[2]==='sign'&&process.send){
  process.once('message',async({origin,quote,required})=>{
    try{
      const q=quote.value
      ensure(origin==='http://127.0.0.1:'+process.env.RP_PORT&&uuid(q.id)&&['rillo','guardian'].includes(q.sku))
      const buyer=await config('buyer')
      const approved=q.search?await config('approved-'+q.id):null
      if(q.search)ensure(isDeepStrictEqual(approved,quote),'Order not approved.')
      const product=approved?.value.trust??await productPin(q.sku,q.trust.htmlSha256)
      checkOffer(quote,{buyer,pins:await config('public'),product,
        caseId:q.caseId,sku:q.sku,requestId:q.requestId})
      const {data}=await client(origin,buyer)('/orders/'+q.id+'/status')
      ensure(data.quote?.signature===quote.signature&&data.order.status==='accepted'&&
        data.order.payment==='unpaid'&&data.order.delivery==='locked')
      const authorization=await approvePayment(quote,required,origin,await local('treasury.key'))
      process.send(authorization,()=>process.disconnect())
    }catch{process.exitCode=1;process.disconnect()}
  })
}
