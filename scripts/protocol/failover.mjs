import {evm,hub} from '../../src/passport/protocol/config.mjs'
import {follow} from './follow.mjs'
import {readPublic} from './rpc.mjs'

// Retry an entire read, never splice receipts from two sources or mask integrity failures.
export async function withStandby(primary,secondary,signal){
  try{return await primary()}catch(error){
    signal?.throwIfAborted()
    const retryable=error.code==='RETRY_WHOLE_SCAN'||error.name==='TimeoutError'||
      ['ECONNRESET','ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT']
        .includes(error.cause?.code)||
      /^(RPC HTTP |Node read failed: HTTP )(429|502|503|504)$/.test(error.message)
    if(!retryable||!secondary)throw error
    return secondary()
  }
}

export function standbyReader(primary,alternate,request=readPublic){
  const u=new URL(alternate)
  if(u.protocol!=='https:'||u.origin===primary||u.origin!==alternate||![hub,evm].includes(primary))
    throw Error('Distinct HTTPS standby origin required')
  return (url,options)=>{
    const path=new URL(url)
    if(path.origin!==primary||path.username||path.password)throw Error('Unexpected source')
    return request(u.origin+path.pathname+path.search,options)
  }
}

// The history collector normally degrades a failed index to partial coverage.
// While a standby is available propagate transport errors before that conversion.
export function retryingReader(request){
  return async(url,options)=>{
    const restart=()=>{throw Object.assign(Error('Retry complete scan'),{code:'RETRY_WHOLE_SCAN'})}
    const response=await withStandby(()=>request(url,options),restart,options?.signal)
    if([429,502,503,504].includes(response.status)){
      await response.body?.cancel()
      restart()
    }
    return response
  }
}
export function resilientFollow(data,cursor,options={}){
  const guardian=data.protocolInput.kind==='guardian'
  const origin=guardian?evm:hub
  const alternate=guardian?process.env.RP_EVM_STANDBY:process.env.RP_HUB_STANDBY
  const request=options.request??readPublic
  const backup=alternate&&standbyReader(origin,alternate,request)
  if(!backup)return follow(data,cursor,options)
  return withStandby(()=>follow(data,cursor,{...options,request:retryingReader(request)}),async()=>{
    const batch=await follow(data,cursor,{...options,request:backup})
    console.error(JSON.stringify({event:'standby-read',protocol:data.protocol.name,height:batch.height}))
    return batch
  },options.signal)
}
