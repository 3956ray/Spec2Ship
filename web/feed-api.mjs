import assert from 'node:assert/strict'
import {testnetRpc} from '../scripts/me-payment/rpc.mjs'
import pins from '../src/feed/deployment.json' with {type:'json'}
import {anchor,inspect} from '../src/feed/chain.mjs'
import {history} from '../src/feed/store.mjs'
import {series} from '../src/feed/model.mjs'

export async function currentFeed(pool,signal){
  const rpc=testnetRpc()
  signal.addEventListener('abort',()=>rpc.destroy(),{once:true})
  try{
    const {registry,lender,chainId,threshold}=pins
    const ctx=await anchor(rpc,pins)
    const {view}=await inspect(ctx)
    const events=pool?await history(pool):[]
    if(pool&&view.version){
      assert.equal(events.at(-1)?.digest,view.digest)
      assert.equal(events.at(-1)?.version,view.version)
    }
    // Historical observations belong only in version history.
    const current=['Missing','Historical'].includes(view.status)?null:view
    return {registry,lender,chainId,threshold,scope:'public-report',series,height:ctx.block.number,
      checkedAt:new Date().toISOString(),current,history:events}
  }finally{rpc.destroy()}
}

export function feedRoute(pool,read=currentFeed,timeout=17500,retain=2000){
  let active
  return async(req,res)=>{
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});return res.end('{}')}
    if(!active){
      const ctl=new AbortController()
      let timer
      const expired=new Promise(resolve=>{timer=setTimeout(()=>{resolve(null);ctl.abort()},timeout)})
      active=Promise.race([expired,read(pool,ctl.signal)]).catch(()=>null).finally(()=>{
        clearTimeout(timer)
        if(retain)setTimeout(()=>{active=null},retain).unref()
        else active=null
      })
    }
    const response=await active
    if(!response)res.writeHead(503,{'Retry-After':'5'})
    res.end(JSON.stringify(response??{error:'Live verification unavailable.'}))
  }
}
