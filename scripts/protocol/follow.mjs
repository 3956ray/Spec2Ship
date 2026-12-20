import {getAddress,toQuantity,toBeHex} from 'ethers'
import {reader} from '../collect-activity.mjs'
import {hub,evm,vault,application,network,check} from '../../src/passport/protocol/config.mjs'
import {abi} from '../../src/passport/protocol/vault.mjs'
import {readRillo} from './hub.mjs'
import {readGuardian} from './evm.mjs'
import {readPublic,provider} from './rpc.mjs'

const topics=['PaymentDenied','PaymentExecuted','PaymentHeld'].map(k=>abi.getEvent(k).topicHash)
const valid=n=>Number.isSafeInteger(n)&&n>0
export async function hubBlock(height,request=readPublic){
  const {body,source}=await reader(hub,request)('/cosmos/base/tendermint/v1beta1/blocks/'+height)
  const h=body.block.header
  const hash=Buffer.from(body.block_id.hash,'base64').toString('hex')
  check(h.chain_id===network&&valid(+h.height)&&(height==='latest'||+h.height===height)
    &&Number.isFinite(Date.parse(h.time))&&hash.length===64,'Invalid Hub checkpoint')
  return {height:+h.height,hash,time:h.time,network,source}
}

async function evmBlock(height,rpc){
  const row=await rpc('eth_getBlockByNumber',[height==='latest'?height:toQuantity(height),false])
  check(valid(+row.number)&&(height==='latest'||+row.number===height)&&/^0x[0-9a-f]{64}$/.test(row.hash)
    &&valid(+row.timestamp),'Invalid EVM checkpoint')
  return {height:+row.number,hash:row.hash,time:new Date(Number(row.timestamp)*1000).toISOString()}
}

export async function discoverPayments(p,from,to,rpc,decisions=new Map()){
  const logs=await rpc('eth_getLogs',[{address:vault,fromBlock:toQuantity(from),toBlock:toQuantity(to),topics:[topics]}])
  check(Array.isArray(logs)&&logs.length<1000,'Unbounded log page')
  const hashes=new Set()
  for(const l of logs){
    check(l.removed===false&&getAddress(l.address)===vault&&topics.includes(l.topics[0])&&
      valid(+l.blockNumber)&&+l.blockNumber>=from&&+l.blockNumber<=to,'Invalid vault log')
    const tx=await rpc('eth_getTransactionByHash',[l.transactionHash])
    check(tx.hash===l.transactionHash&&tx.blockHash===l.blockHash&&tx.blockNumber===l.blockNumber&&
      getAddress(tx.to)===vault,'Vault log mismatch')
    const [intent]=abi.decodeFunctionData('requestPayment',tx.input)
    if(String(intent.agentId)!==p.identity.agentId||intent.agentSigner!==p.subject)continue
    check(!hashes.has(tx.hash),'Duplicate payment decision')
    hashes.add(tx.hash)
    decisions.set(tx.hash,l)
  }
  return [...hashes]
}

export function checkHubAnchor(input,base){
  const pin=JSON.parse(Buffer.from(input.evidence,'base64')).discovery.snapshot
  // Pre-2.7 snapshots carry the raw response digest, not a decoded block id.
  check(pin.hash?pin.hash===base.hash:!!pin.source?.responseSha256&&
    pin.source.responseSha256===base.source.responseSha256,'Original block changed')
}

export async function paymentWindow(p,from,end,rpc,decisions){
  if(from>end)return []
  const seen=await discoverPayments(p,from,end,rpc,decisions)
  const known=new Set(p.rows.filter(r=>r.height>=from&&r.height<=end).map(r=>r.txHash))
  const added=seen.filter(hash=>!known.delete(hash))
  check(!known.size,'Missing historical decision')
  return added
}

// Require the indexed event in the exact receipt that will be signed.
// A matching transaction hash alone cannot establish the vault outcome.
export function checkReceipts(input,decisions){
  const receipts=new Map([...input.requests,...input.history.events]
    .map(({receipt})=>[receipt.transactionHash,receipt]))
  for(const [hash,event] of decisions){
    const receipt=receipts.get(hash)
    const matches=receipt?.logs.filter(l=>l.logIndex===event.logIndex)??[]
    const row=matches[0]
    check(receipt?.status==='0x1'&&matches.length===1&&row.removed===false&&
      getAddress(row.address)===getAddress(event.address)&&
      ['transactionHash','transactionIndex','blockHash','blockNumber','data'].every(k=>row[k]===event[k])&&
      row.topics.length===event.topics.length&&row.topics.every((v,i)=>v===event.topics[i]),
      'Indexed event missing or different in receipt')
  }
}

async function revocation(p,from,end,rpc,decisions){
  if(from>end)return 0
  const logs=await rpc('eth_getLogs',[{address:application,fromBlock:toQuantity(from),toBlock:toQuantity(end),
    topics:[abi.getEvent('AgentRevoked').topicHash,toBeHex(BigInt(p.identity.agentId),32)]}])
  check(Array.isArray(logs)&&logs.length<=1,'Ambiguous revocation')
  if(logs.length){
    const revokedAt=Number(logs[0].blockNumber)
    check(logs[0].removed===false&&valid(revokedAt)&&revokedAt>=from&&revokedAt<=end,'Invalid revocation')
    decisions.set(logs[0].transactionHash,logs[0])
    return revokedAt
  }
  return 0
}

// Poll the approved test deployments only. Keep an overlap for late EVM indexing.
// Hub indexes are re-read in full to include authorizations by other addresses.
export async function follow(data,cursor,{request=readPublic,signal}={}){
  const p=data.protocol,guardian=data.protocolInput.kind==='guardian'
  const read=(url,options)=>{signal?.throwIfAborted();return request(url,options)}
  const rpc=provider(evm,read)
  if(guardian)check(Number(await rpc('eth_chainId'))===400,'Unexpected network')
  const block=n=>guardian?evmBlock(n,rpc):hubBlock(n,read)
  const tip=await block('latest')
  const lag=Date.now()-Date.parse(tip.time)
  check(lag>=-60000&&lag<300000,'Stale head')
  const start=cursor?.height??p.throughHeight
  check(tip.height-6>=start,'Head behind checkpoint')
  const base=await block(start)
  if(cursor)check(base.hash===cursor.hash,'Checkpoint changed')
  else {
    check(Date.parse(base.time)===Date.parse(p.cutoff),'Original cutoff changed')
    if(guardian)check([...data.protocolInput.requests,...data.protocolInput.history.events]
      .some(r=>r.block.hash===base.hash&&+r.block.number===start),'Original block changed')
    else {
      checkHubAnchor(data.protocolInput,base)
    }
  }
  const end=guardian?Math.min(start+5000,tip.height-6):tip.height-6
  const anchor=await block(end)
  let input,auditFrom
  if(guardian){
    const decisions=new Map()
    const old=p.rows.map(r=>r.txHash)
    const first=cursor?.first??p.throughHeight+1
    const from=Math.max(first,start-31)
    // Revisit one older page on every tick, including after a successful
    // publication. A later payment must not hide a delayed earlier log.
    const auditStart=Math.max(first,cursor?.auditFrom??first)
    const auditEnd=Math.min(from-1,auditStart+4999)
    const delayed=await paymentWindow(p,auditStart,auditEnd,rpc,decisions)
    auditFrom=auditEnd>=from-1?first:auditEnd+1
    if(from<=end||delayed.length){
      const found=[...delayed,...await paymentWindow(p,from,end,rpc,decisions)]
      let revokedAt=0
      if(!p.timeline.some(t=>t.revoked)){
        revokedAt=await revocation(p,auditStart,auditEnd,rpc,decisions)||await revocation(p,from,end,rpc,decisions)
      }
      if(found.length||revokedAt){
        input=await readGuardian([...old,...found],rpc,revokedAt)
        check(input.history.through<=end&&input.requests.filter(r=>found.includes(r.tx.hash))
          .every(r=>+r.block.number>=first&&+r.block.number<=end),'Inconsistent log window')
      }
    }
    checkReceipts(input??data.protocolInput,decisions)
  }else{
    input=await readRillo(p.subject,read,anchor)
  }
  check((await block(end)).hash===anchor.hash&&(await block(start)).hash===base.hash,'Chain changed during scan')
  return {input,auditFrom,height:end,hash:anchor.hash,behind:end<tip.height-6}
}
