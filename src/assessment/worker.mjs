import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {keccak256} from 'ethers'
import {one} from '../commerce/db.mjs'
import {scanStream} from '../feed/source.mjs'
import {claim,release,finalize} from './store.mjs'
import {anchor,confirmed,eventHash,inspect} from './chain.mjs'
import {issue,outcome,scoreInput,target} from './private.mjs'

async function settle(db,ctx,row,job){
  const receipt=await confirmed(ctx,job.tx,job)
  if(!receipt)return false
  if(receipt.reverted){
    await db.query("UPDATE assessment_jobs SET pending=NULL WHERE lease=$1 AND pending->>'tx'=$2",[row.lease,job.tx])
    await release(db,row,30,true)
  }else assert.equal((await finalize(db,row,job,receipt.block)).rowCount,1)
  return true
}

// Restricted transaction signer shared with the public report stream. Never
// accept a target, calldata, payment or gas limit from the requesting contract.
async function publish(pool,ctx,row,job,signer){
  const db=await pool.connect()
  try{
    if(!(await one(db,"SELECT pg_try_advisory_lock(hashtext('rp_feed_400')) AS held")).held||
      await one(db,'SELECT 1 FROM rp_stream WHERE pending IS NOT NULL')||
      await one(db,'SELECT 1 FROM assessment_jobs WHERE pending IS NOT NULL AND lease IS DISTINCT FROM $1',[row.lease])){
      return await release(db,row,5)
    }
    const {rpc,oracle}=ctx
    if(row.pending){
      if(await settle(db,ctx,row,job))return
      if(await rpc.getTransaction(job.tx))return await release(db,row,5)
    }
    const nonce=await rpc.getTransactionCount(signer.address,'pending')
    assert.equal(nonce,await rpc.getTransactionCount(signer.address,'latest'))
    if(!row.pending){
      Object.assign(job,{nonce,price:await rpc.send('eth_gasPrice',[])})
      assert(await oracle.fulfillAssessment.estimateGas(...job.args,{from:signer.address})<450000n)
    }
    assert.equal(job.nonce,nonce)
    assert.equal(job.args[0],row.id)
    assert(BigInt(job.price)>0n&&BigInt(job.price)<=100000000n)
    const data=oracle.interface.encodeFunctionData('fulfillAssessment',job.args)
    const raw=await signer.signTransaction({to:oracle.target,data,nonce,chainId:400,type:0,
      gasLimit:500000n,gasPrice:BigInt(job.price),value:0n})
    const hash=keccak256(raw)
    if(row.pending)assert.equal(job.tx,hash)
    else{
      job.tx=hash
      const saved=await db.query(`UPDATE assessment_jobs SET pending=$2 WHERE lease=$1
        AND lease_end>now() AND pending IS NULL AND version=$3`,[row.lease,job,row.version])
      assert.equal(saved.rowCount,1)
    }
    assert.equal((await rpc.broadcastTransaction(raw)).hash,hash)
    await rpc.waitForTransaction(hash,3,32000)
    const tip=await rpc.getBlock('latest')
    if(!await settle(db,{...ctx,tip},row,job))await release(db,row,5)
  }finally{db.release(true)}
}

export async function assessmentTick(store,rpc,pins,{signer},keys,{scan=scanStream}={}){
  assert.equal(signer.address,pins.issuer)
  const pool=store.pool
  const ctx=await anchor(rpc,pins)
  const count=Number(await ctx.oracle.count(ctx.at))
  if(!count)return
  const row=await claim(pool,pins.oracle,count,randomUUID())
  if(!row)return
  try{
    if(row.pending)return await publish(pool,ctx,row,row.pending,signer)
    const {r,status,monitoring}=await inspect(ctx,row.id)
    if(status!=='Pending'&&!monitoring)return await release(pool,row,r.refunded||status==='Revoked'?86400:55)
    assert.equal(Number(r.version),row.version)
    if(!row.request_tx){
      const hash=await eventHash(ctx.oracle,'Requested',row.id,Number(r.openedBlock))
      await pool.query('UPDATE assessment_jobs SET request_tx=$2 WHERE lease=$1',[row.lease,hash])
    }
    const box=await ctx.oracle.sealedInput(row.id,ctx.at)
    const {subject,salt}=target(keys,pins,r,box)
    const signal=AbortSignal.timeout(115000)
    const batch=await scan({key:'private',subject,input:row.snapshot?keys.open(row.snapshot):null},signal)
    signal.throwIfAborted()
    const fact=scoreInput(batch.input,subject)
    const now=Math.floor(Date.now()/1000)
    assert(fact.cutoff<=now+10&&now-fact.cutoff<480&&fact.height>=Number(row.source_height))
    const snapshot=keys.seal(batch.input)
    if(row.version&&BigInt(row.subscribed)===r.monitorUntil&&!batch.added&&now-Number(r.checkedAt)<1500){
      await pool.query(`UPDATE assessment_jobs SET checks=checks+1,checked=now(),snapshot=$2,source_height=$3,
        failures=0,lease=NULL,lease_end=NULL,due=now()+interval '25 seconds' WHERE lease=$1 AND lease_end>now()`,
        [row.lease,snapshot,fact.height])
      return
    }
    if(fact.height<=r.height||fact.cutoff<=r.checkedAt)return await release(pool,row,10)
    const proof=await issue(pins,{id:row.id,version:row.version,epoch:Number(r.epoch),ticket:r.ticket,salt},fact,signer)
    const args=[row.id,row.version+1,proof.value.digest,fact.height,fact.cutoff,outcome(fact.score)]
    await publish(pool,ctx,row,{args,snapshot,until:Number(r.monitorUntil),proof:keys.seal(proof)},signer)
  }catch(e){
    await release(pool,row,Math.min(120,5*2**Math.min(row.failures,5)),true)
    throw e
  }
}
