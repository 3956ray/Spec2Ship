import assert from 'node:assert/strict'
import {Contract,keccak256} from 'ethers'
import abi from './abi.json' with {type:'json'}

export function contracts(rpc,p){
  return {
    registry:new Contract(p.registry,abi.InstitutionRegistry,rpc),
    oracle:new Contract(p.oracle,abi.AssessmentOracle,rpc),
    lender:new Contract(p.lender,abi.InstitutionalLender,rpc)
  }
}
export async function anchor(rpc,p,number){
  assert.equal((await rpc.getNetwork()).chainId,400n)
  const {registry,oracle,lender}=contracts(rpc,p)
  const tip=await rpc.getBlock('latest')
  if(number==null)assert(Math.abs(tip.timestamp-Date.now()/1000)<180,'EVM unavailable')
  const block=await rpc.getBlock(number??tip.number-2)
  assert(block?.hash&&block.number<=tip.number-2)
  const at={blockTag:block.number}
  const [mandate,...values]=await Promise.all([
    registry.mandate(p.lender,at),lender.oracle(at),oracle.registry(at),oracle.issuer(at),
    oracle.token(at),oracle.merchant(at),oracle.PRICE(at),oracle.MINIMUM(at),
    ...[p.registry,p.oracle,p.lender,p.asset].map(async a=>keccak256(await rpc.getCode(a,block.number)))
  ])
  assert.deepEqual(values,[p.oracle,p.registry,p.issuer,p.asset,p.merchant,10000n,90n,
    ...p.deployments.map(v=>v.codeHash),p.assetHash])
  const active=mandate.org===p.org&&mandate.payer===p.payer&&Number(mandate.until)>tip.timestamp
  return {rpc,p,registry,oracle,lender,at,block,tip,mandate,active}
}

export async function inspect(ctx,id){
  const {oracle,lender,at,p,active,mandate,tip}=ctx
  const [r,result,decision]=await Promise.all([oracle.getRequestStatus(id,at),lender.results(id,at),lender.evaluate(id,at)])
  assert.equal(r.consumer,p.lender)
  assert.equal(r.payer,p.payer)
  assert.deepEqual([...result],[r.digest,r.version,r.outcome])
  const granted=active&&mandate.epoch===r.epoch
  const status=r.refunded?'Refunded':!granted?'Revoked':r.version===0n?
    (r.deadline>tip.timestamp?'Pending':'Expired'):!r.outcome?'Unrated':
    (r.validUntil<=tip.timestamp?'Expired':'Active')
  if(status==='Active')assert(decision[0]&&decision[1]===(r.outcome===2n))
  return {r,status,granted,monitoring:granted&&r.monitorUntil>tip.timestamp,meets:status==='Active'?decision[1]:null}
}
export async function eventHash(contract,event,id,block){
  const logs=await contract.queryFilter(contract.filters[event](id),block,block)
  assert.equal(logs.length,1)
  return logs[0].transactionHash
}
export async function confirmed(ctx,tx,job){
  const {rpc,p}=ctx
  const receipt=await rpc.getTransactionReceipt(tx)
  if(!receipt||receipt.blockNumber+2>ctx.tip.number)return null
  assert.equal(receipt.from,p.issuer)
  assert.equal(receipt.to,p.oracle)
  const block=await rpc.getBlock(receipt.blockNumber)
  assert.equal(block.hash,receipt.blockHash)
  if(!receipt.status)return {reverted:true}
  for(const [c,name] of [[ctx.lender,'Received'],[ctx.oracle,'Delivered']]){
    const logs=receipt.logs.filter(l=>l.address===c.target).map(l=>c.interface.parseLog(l)).filter(e=>e?.name===name)
    assert.equal(logs.length,1)
    const [id,version,digest,,,outcome]=job.args
    assert.deepEqual([...logs[0].args],[BigInt(id),BigInt(version),digest,BigInt(outcome)])
  }
  return {block:receipt.blockNumber}
}
