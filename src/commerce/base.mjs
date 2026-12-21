
import {settlement} from './settlement.mjs'
import {Interface,getAddress} from 'ethers'
import {createPublicClient,http} from 'viem'
import {baseSepolia} from 'viem/chains'
import {asset,network,ensure} from './proof.mjs'

const token=new Interface([
  'event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
  'function authorizationState(address authorizer,bytes32 nonce) view returns (bool)'
])
export function attest(receipt,order,attempt){
  ensure(receipt.status==='success'&&receipt.transactionHash.toLowerCase()===attempt.hash.toLowerCase(),
    '交易未成功或交易号不匹配',409)
  const logs=receipt.logs.filter(l=>!l.removed&&getAddress(l.address)===asset)
    .map(l=>({idx:l.logIndex,event:token.parseLog(l)}))
  const used=logs.filter(l=>l.event?.name==='AuthorizationUsed')
  const transfers=logs.filter(l=>l.event?.name==='Transfer')
  // Fail closed for a batched transaction. Independent events in another payment
  // in the same tx must never satisfy this order's authorization.
  ensure(used.length===1&&transfers.length===1&&used[0].event.args.authorizer===order.payer&&
    used[0].event.args.nonce===attempt.nonce,'未找到唯一对应的付款授权',409)
  const {from,to,value}=transfers[0].event.args
  ensure(from===order.payer&&to===order.payTo&&value.toString()===order.amount,'代币实际收付与订单不一致',409)
  return {network,asset,orderId:order.id,transaction:receipt.transactionHash,logIndex:transfers[0].idx,
    blockNumber:String(receipt.blockNumber),blockHash:receipt.blockHash,nonce:attempt.nonce,
    direction:'in',from,to,amount:order.amount}
}
export function baseReader(rpc=createPublicClient({
  chain:baseSepolia,transport:http('https://sepolia.base.org',{retryCount:1,timeout:10000}),cacheTime:0
})){
  ensure(settlement.chainId===84532,'Base settlement unavailable for this profile')
  return receiptReader(rpc)
}
export function receiptReader(rpc){
  async function height(){
    ensure(await rpc.getChainId()===settlement.chainId,'Settlement chain mismatch',503)
    return await rpc.getBlockNumber()
  }
  async function inspect(q,a){
    if(settlement.chainId===400)ensure(q.asset===asset&&q.network===network,'Wrong ME token or chain')
    const latest=await height()
    if(a.hash){
      const receipt=await rpc.getTransactionReceipt({hash:a.hash})
      if(latest<receipt.blockNumber+(settlement.chainId===400?3n:1n))return {}
      const block=await rpc.getBlock({blockNumber:receipt.blockNumber})
      ensure(receipt.blockHash===block.hash,'区块仍待确认',409)
      if(receipt.status==='reverted'){
        ensure(receipt.transactionHash.toLowerCase()===a.hash.toLowerCase(),'Receipt mismatch',409)
        // A reverted relay transaction consumed gas, not necessarily the payer's
        // authorization. Resume nonce discovery until consumed or safely expired.
        return {reverted:a.hash}
      }
      return {proof:attest(receipt,q,a)}
    }
    // A timeout is ambiguous. Search the nonce even if a worker never received a tx hash.
    const first=BigInt(a.start_block)
    if(latest<first)return {}
    // Public Base Sepolia limits eth_getLogs to a 200-block range.
    const topics=token.encodeFilterTopics('AuthorizationUsed',[q.payer,a.nonce])
    // Look ahead while finality lags. Only persist progress over finalized empty blocks.
    let last=first-1n
    for(let page=0;page<4&&last<latest;page++){
      const start=last+1n
      last=latest<start+127n?latest:start+127n
      const hits=await rpc.request({method:'eth_getLogs',params:[{address:asset,topics,
        fromBlock:'0x'+start.toString(16),toBlock:'0x'+last.toString(16)}]})
      if(hits.length===1&&!hits[0].removed)return {hash:hits[0].transactionHash}
      ensure(hits.length===0,'付款授权仍待核对',409)
    }
    const safe=settlement.chainId===400?
      await rpc.getBlock({blockNumber:latest-6n}):await rpc.getBlock({blockTag:'finalized'})
    // The token retains consumed nonces across all earlier windows.
    if(safe.timestamp>BigInt(a.valid_before)){
      const data=token.encodeFunctionData('authorizationState',[q.payer,a.nonce])
      const r=await rpc.call({to:asset,data,blockNumber:safe.number})
      if(!token.decodeFunctionResult('authorizationState',r.data)[0]) return {expired:true}
    }
    const next=(safe.number<last?safe.number:last)+1n
    return {cursor:String(next>first?next:first)}
  }
  return {height,inspect}
}
