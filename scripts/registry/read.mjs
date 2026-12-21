import {Contract,keccak256,id} from 'ethers'
import assert from 'node:assert/strict'
import {behaviorPolicy,gradeBands} from '../../src/passport/protocol/behavior.mjs'
import {testnetRpc} from '../me-payment/rpc.mjs'

export const decisions=['Unavailable','Below threshold','Meets threshold']
const statuses=['Missing','Active','Expired','Revoked']
const registryAbi=[
  'function issuer() view returns(address)',
  'function MODEL() view returns(bytes32)',
  'function lookup(address) view returns((uint64 version,uint64 observedBlock,uint64 validUntil,uint16 score,uint8 coverage,bool revoked,bytes32 digest),uint8)',
  'function verify(address,uint64,bytes32) view returns(bool)'
]
const lendingAbi=[
  'function registry() view returns(address)',
  'function THRESHOLD() view returns(uint16)',
  'function evaluate(address,uint64,bytes32) view returns(uint8)'
]

export async function readState(rpc,pins,height) {
  const {issuer,subject,registry,lender,chainId}=pins
  assert.equal(chainId,400)
  assert.equal((await rpc.getNetwork()).chainId,400n)
  const block=height??await rpc.getBlockNumber()
  const at={blockTag:block}
  const reg=new Contract(registry,registryAbi,rpc)
  const loan=new Contract(lender,lendingAbi,rpc)
  const [source,owner,model,threshold,regCode,loanCode,[entry,index]]=await Promise.all([
    loan.registry(at),reg.issuer(at),reg.MODEL(at),loan.THRESHOLD(at),
    rpc.getCode(registry,block),rpc.getCode(lender,block),reg.lookup(subject,at)
  ])
  assert.equal(source,registry)
  assert.equal(owner,issuer)
  assert.equal(model,id(behaviorPolicy.version+':synthetic-testnet'))
  assert.equal(threshold,900n)
  assert.equal(keccak256(regCode),pins.registryCodeHash)
  assert.equal(keccak256(loanCode),pins.lenderCodeHash)
  const args=[subject,entry.version,entry.digest,at]
  const [verified,decisionIndex]=await Promise.all([reg.verify(...args),loan.evaluate(...args)])
  const decision=decisions[Number(decisionIndex)], status=statuses[Number(index)]
  assert(status&&decision&&verified===(status==='Active'))
  assert.equal(Number(decisionIndex),verified?(entry.score>=threshold?2:1):0)
  const score=verified?Number(entry.score)/10:null
  const grade=verified?gradeBands(behaviorPolicy).find(b=>score>=b.min).letter:null
  return {chainId,registry,lender,subject,block,version:Number(entry.version),score,grade,status,decision,
    verified,digest:entry.digest,coverage:Number(entry.coverage),validUntil:Number(entry.validUntil),
    observedBlock:Number(entry.observedBlock)}
}

export async function current(pins,signal) {
  const rpc=testnetRpc()
  const cancel=()=>rpc.destroy()
  signal?.addEventListener('abort',cancel,{once:true})
  try {
    const head=await rpc.getBlock('latest')
    assert(Date.now()/1000-head.timestamp<120&&head.timestamp<=Date.now()/1000+30,'Stale head')
    assert(head.number>=pins.steps.at(-1).checkBlock,'Behind recorded test')
    const state=await readState(rpc,pins,head.number)
    assert.equal((await rpc.getBlock(head.number)).hash,head.hash)
    return state
  } finally {
    signal?.removeEventListener('abort',cancel)
    if(!rpc.destroyed)rpc.destroy()
  }
}
