import {Contract,getAddress,keccak256,toUtf8String} from 'ethers'
import assert from 'node:assert/strict'
import {series} from './model.mjs'

const record='(uint64 version,uint64 epoch,uint64 height,uint64 checkedAt,uint64 updatedAt,uint64 expires,uint16 tenths,uint8 coverage,bytes32 digest,bool rated,bool historical)'
export function contracts(rpc,pins) {
  const reg=new Contract(pins.registry,[
    'function issuer() view returns(address)','function REPORT() view returns(bytes32)',
    'function grade(uint16) pure returns(bytes1)','function state(bytes32) view returns(uint8)','function consent(bytes32) view returns(uint64 epoch,uint64 until)',
    'function lookup(bytes32) view returns('+record+')','function publish(bytes32,'+record+')',
    'function verify(address,bytes32) view returns(bool)',
    'event Published(bytes32 indexed key,uint64 indexed version,bytes32 digest,uint64 height,bool rated)'
  ],rpc)
  const loan=new Contract(pins.lender,[
    'function MIN_TENTHS() view returns(uint16)','function registry() view returns(address)',
    'function evaluate(address,bytes32) view returns(bool,bool)',
    'function evaluateReport(bytes32) view returns(bool,bool)'
  ],rpc)
  return {reg,loan}
}
export async function anchor(rpc,pins,atHeight) {
  assert.equal((await rpc.getNetwork()).chainId,400n)
  const block=await rpc.getBlock(atHeight??'latest')
  assert(block&&block.hash)
  if(atHeight===undefined)assert(Math.abs(Date.now()/1000-block.timestamp)<180,'Stale EVM head')
  const at={blockTag:block.number}
  const {reg,loan}=contracts(rpc,pins)
  const [source,issuer,report,min,a,b]=await Promise.all([loan.registry(at),reg.issuer(at),reg.REPORT(at),
    loan.MIN_TENTHS(at),rpc.getCode(reg.target,block.number),rpc.getCode(loan.target,block.number)])
  assert.equal(source,pins.registry)
  assert.equal(issuer,pins.issuer)
  assert.equal(report,series)
  assert.equal(min,BigInt(pins.threshold*10))
  assert.equal(keccak256(a),pins.deployments[0].codeHash)
  assert.equal(keccak256(b),pins.deployments[1].codeHash)
  return {reg,loan,block,at}
}
export function verifyAt({loan,at},key,digest) {
  return key===series?loan.evaluateReport(digest,at):loan.evaluate(getAddress(key.slice(-40)),digest,at)
}
export async function inspect(ctx,key=series) {
  const {reg,block,at}=ctx
  const [r,s,grant]=await Promise.all([reg.lookup(key,at),reg.state(key,at),reg.consent(key,at)])
  const [verified,meets]=await verifyAt(ctx,key,r.digest)
  assert.equal(verified,s===1n)
  assert.equal(meets,verified&&r.tenths>=900n)
  const status=['Missing','Active','Expired','Revoked','Stale','Historical'][Number(s)]
  assert(status)
  const score=r.rated?Number(r.tenths)/10:null
  const grade=r.rated?toUtf8String(await reg.grade(r.tenths,at)):null
  const decision=verified?(meets?'Meets threshold':'Below threshold'):'Unavailable'
  const view={version:Number(r.version),score:verified?score:null,grade:verified?grade:null,
    observedBlock:Number(r.height),validUntil:new Date(Number(r.expires)*1000).toISOString(),
    freshUntil:new Date(Math.min(Number(r.expires),Number(r.checkedAt)+3600)*1000).toISOString(),
    verified,status,decision,digest:r.digest}
  return {view,r,grant,score,grade,block:block.number}
}
export async function confirm(rpc,pins,job) {
  const receipt=await rpc.getTransactionReceipt(job.tx)
  assert(receipt&&receipt.status===1&&receipt.from===pins.issuer&&receipt.to===pins.registry)
  assert((await rpc.getBlockNumber())>=receipt.blockNumber+2,'Awaiting confirmations')
  const ctx=await anchor(rpc,pins,receipt.blockNumber)
  assert.equal(ctx.block.hash,receipt.blockHash)
  const {view,r,score,grade}=await inspect(ctx,job.key)
  const entry=job.entry
  assert.equal(receipt.logs.length,1)
  const event=ctx.reg.interface.parseLog(receipt.logs[0])
  assert(event.name==='Published'&&event.args.key===job.key&&event.args.digest===entry.digest)
  for(const field of Object.keys(entry)){
    if(field==='updatedAt')assert.equal(Number(r.updatedAt),ctx.block.timestamp)
    else assert.equal(String(r[field]),String(entry[field]),field)
  }
  if(job.previous)assert.equal((await verifyAt(ctx,job.key,job.previous))[0],false)
  // A later transaction in the publication block may already revoke the
  // grant. Commit the mined version, without asserting currency or a score.
  if(view.status==='Revoked'){
    return {...view,tx:job.tx,block:receipt.blockNumber,mode:job.mode}
  }
  assert.equal(view.verified,entry.rated&&!entry.historical)
  return {...view,score,grade,tx:job.tx,block:receipt.blockNumber,mode:job.mode}
}
