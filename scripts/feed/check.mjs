import assert from 'node:assert/strict'
import {authenticateEnvelope} from '../../src/commerce/proof.mjs'
import {anchor,inspect,verifyAt} from '../../src/feed/chain.mjs'
import {series,publisher} from '../../src/feed/model.mjs'
import pins from '../../src/feed/deployment.json' with {type:'json'}

export function checkAck(ack,v){
  const a=authenticateEnvelope('registry ack',ack,publisher)
  for(const key of ['tx','digest','series','version'])assert.equal(a[key],v[key])
  assert(Date.parse(a.acknowledgedAt)>=Date.parse(v.confirmedAt))
}
export async function checkAlert(rpc,proof){
  const v=authenticateEnvelope('registry change',proof,publisher)
  assert.equal(v.chainId,400)
  assert.equal(v.series,series)
  for(const key of ['registry','lender'])assert.equal(v[key],pins[key])
  const [ctx,receipt,tip]=await Promise.all([
    anchor(rpc,pins,v.block),rpc.getTransactionReceipt(v.tx),anchor(rpc,pins)])
  assert.equal(receipt.blockHash,ctx.block.hash)
  assert(receipt.status===1&&receipt.from===publisher&&receipt.to===pins.registry)
  const log=ctx.reg.interface.parseLog(receipt.logs[0])
  assert(log.name==='Published'&&log.args.key===series&&log.args.digest===v.digest)
  assert(tip.block.number>=v.block+2)
  const {view,score,grade}=await inspect(ctx)
  for(const k of ['version','observedBlock','validUntil','freshUntil','verified','status','decision','digest'])assert.equal(v[k],view[k],k)
  assert.equal(v.score,v.status==='Revoked'?null:score)
  assert.equal(v.grade,v.status==='Revoked'?null:grade)
  if(v.previous)assert.equal((await verifyAt(ctx,series,v.previous))[0],false)
  const latest=await inspect(tip)
  assert(latest.view.version>=v.version)
  if(latest.view.version===v.version)assert.equal(latest.view.digest,v.digest)
  // A delayed notification is an audit record. Recheck any live decision separately.
  return {v,current:latest.view.version===v.version&&latest.view.verified}
}
