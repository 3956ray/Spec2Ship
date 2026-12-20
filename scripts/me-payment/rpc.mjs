import {FetchRequest,JsonRpcProvider} from 'ethers'
import {evm} from '../../src/passport/protocol/config.mjs'

export function testnetRpc(){
  const request=new FetchRequest(evm)
  request.timeout=18000
  request.setHeader('User-Agent','Spec2Ship-RiskPassport/1.0 (ME testnet)')
  request.setHeader('Accept','application/json')
  request.setThrottleParams({maxAttempts:1})
  return new JsonRpcProvider(request,undefined,{batchMaxCount:1,cacheTimeout:-1})
}
