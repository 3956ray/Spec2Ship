import {feedRoute} from './feed-api.mjs'
import {testnetRpc} from '../scripts/me-payment/rpc.mjs'
import {signEnvelope,ensure} from '../src/commerce/proof.mjs'
import pins from '../src/assessment/deployment.json' with {type:'json'}
import {anchor} from '../src/assessment/chain.mjs'
import {publicView,privateView} from '../src/assessment/read.mjs'
import {keyring} from '../src/assessment/private.mjs'
import {assessmentTick} from '../src/assessment/worker.mjs'

async function onChain(read,signal){
  const rpc=testnetRpc()
  const abort=()=>rpc.destroy()
  signal.addEventListener('abort',abort,{once:true})
  try{return await read(rpc)}
  finally{signal.removeEventListener('abort',abort);rpc.destroy()}
}

export function assessmentRoutes(ctx){
  const keys=ctx&&keyring(process.env.RP_ISSUER_SEED)
  const pool=ctx?.store.pool
  const status=feedRoute(pool,(_,signal)=>onChain(async rpc=>{
    const view=await publicView(await anchor(rpc,pins),pool)
    if(ctx)view.encryption=await signEnvelope('assessment key',
      {chainId:400,oracle:pins.oracle,publicKey:keys.publicKey},ctx.merchant.signer)
    return view
  },signal),17500,0)
  let active=false
  async function tick(){
    if(active||!ctx)return
    active=true
    try{
      await onChain(rpc=>assessmentTick(ctx.store,rpc,pins,ctx.merchant,keys),AbortSignal.timeout(200000))
    }catch(e){console.error('Assessment retry',e.code??e.name)}
    finally{active=false}
  }
  async function report(run,id){
    const viewer=['buyer','reader']
    const buyer=await run(viewer,(_,g)=>g)
    const value=await onChain(async rpc=>privateView(await anchor(rpc,pins),pool,keys,buyer,id),AbortSignal.timeout(20000))
    await run(viewer,(_,g)=>ensure(g.id===buyer.id,'Session changed',401))
    return value
  }
  return {status,tick,report}
}
