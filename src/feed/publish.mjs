import assert from 'node:assert/strict'
import {keccak256} from 'ethers'
import {accounts} from '../passport/protocol/config.mjs'
import {one} from '../commerce/db.mjs'
import {series,publisher} from './model.mjs'
import {anchor,confirm,inspect} from './chain.mjs'
import {candidates,record} from './store.mjs'
import {proposal,scanStream} from './source.mjs'

// Save the intent and deterministic transaction hash before broadcasting. Rebuild
// the same call on restart, never sign a destination or calldata supplied by a user.
async function signed(ctx,signer,job){
  const {key,entry,nonce,price}=job
  assert.equal(job.registry,ctx.reg.target)
  assert.equal(job.lender,ctx.loan.target)
  assert(BigInt(price)>0n&&BigInt(price)<=100000000n)
  const data=ctx.reg.interface.encodeFunctionData('publish',[key,entry])
  const raw=await signer.signTransaction({to:ctx.reg.target,chainId:400,type:0,nonce,gasLimit:350000n,
    gasPrice:BigInt(price),data,value:0n})
  return {raw,tx:keccak256(raw)}
}
async function settle(db,rpc,pins,merchant,stream){
  const job=stream.pending
  const receipt=await rpc.getTransactionReceipt(job.tx)
  if(!receipt||await rpc.getBlockNumber()<receipt.blockNumber+2)return false
  if(receipt.status===0){
    assert.equal(receipt.from,merchant.signer.address)
    await db.query(`UPDATE rp_stream SET pending=NULL,last_error='reverted',due=now()+interval '1 minute'
      WHERE key=$1 AND pending->>'tx'=$2`,[stream.key,job.tx])
    return true
  }
  const event=await confirm(rpc,pins,job)
  await record(db,merchant,stream,event)
  return true
}

async function send(db,rpc,pins,merchant,stream,job,ctx){
  const signer=merchant.signer
  if(stream.pending){
    if(await settle(db,rpc,pins,merchant,stream))return
    if(await rpc.getTransaction(job.tx))return
  }
  const nonce=await rpc.getTransactionCount(signer.address,'pending')
  assert.equal(nonce,await rpc.getTransactionCount(signer.address,'latest'))
  if(!stream.pending){
    Object.assign(job,{nonce,price:await rpc.send('eth_gasPrice',[]),registry:pins.registry,lender:pins.lender})
    assert((await ctx.reg.publish.estimateGas(job.key,job.entry,{from:signer.address}))<330000n)
  }
  assert.equal(job.nonce,nonce)
  const {raw,tx}=await signed(ctx,signer,job)
  if(stream.pending)assert.equal(job.tx,tx)
  else{
    job.tx=tx
    const saved=await db.query(`UPDATE rp_stream SET pending=$2 WHERE key=$1 AND pending IS NULL AND version=$3`,
      [stream.key,job,stream.version])
    assert.equal(saved.rowCount,1)
  }
  const response=await rpc.broadcastTransaction(raw)
  assert.equal(response.hash,tx)
  // A later scheduled tick can finish verification after a timeout or restart.
  await rpc.waitForTransaction(tx,3,30000)
  await settle(db,rpc,pins,merchant,{...stream,pending:job})
}

export async function publishTick(store,rpc,pins,merchant,{scan=scanStream}={}){
  assert.equal(merchant.signer.address,pins.issuer)
  const db=await store.pool.connect()
  let stream
  try{
    if(!(await one(db,"SELECT pg_try_advisory_lock(hashtext('rp_feed_400')) AS held")).held)return
    if(await one(db,"SELECT 1 FROM assessment_jobs WHERE pending IS NOT NULL"))return
    stream=await one(db,'SELECT * FROM rp_stream WHERE pending IS NOT NULL')
    if(stream){
      const ctx=await anchor(rpc,pins)
      return await send(db,rpc,pins,merchant,stream,stream.pending,ctx)
    }
    const active=[{key:series,subject:accounts.agent},...await candidates(db)]
    for(const {key,subject} of active)await db.query(
      'INSERT INTO rp_stream(key,subject) VALUES($1,$2) ON CONFLICT DO NOTHING',[key,subject])
    const {rows}=await db.query(`SELECT * FROM rp_stream WHERE key=ANY($1::text[]) AND due<=now()
      ORDER BY due,key LIMIT 8`,[active.map(a=>a.key)])
    if(!rows.length)return
    const first=await anchor(rpc,pins)
    let failure
    for(stream of rows){
      try{
        const grant=await first.reg.consent(stream.key,first.at)
        if(Number(grant.until)<=first.block.timestamp+60){
          await db.query("UPDATE rp_stream SET due=now()+interval '2 minutes' WHERE key=$1",[stream.key])
          continue
        }
        const signal=AbortSignal.timeout(125000)
        const batch=await scan(stream,signal)
        signal.throwIfAborted()
        const ctx=await anchor(rpc,pins)
        const state=await inspect(ctx,stream.key)
        assert.equal(state.grant.epoch,grant.epoch)
        const job=proposal(stream,batch,state,ctx.block.timestamp)
        if(job){
          // Never hold the signer across a second publication in the same slot.
          return await send(db,rpc,pins,merchant,stream,job,ctx)
        }
        await db.query(`UPDATE rp_stream SET checked=now(),failures=0,last_error=NULL,
          due=now()+interval '35 seconds' WHERE key=$1`,[stream.key])
      }catch(e){
        await db.query(`UPDATE rp_stream SET failures=failures+1,last_error='retrying',
          due=now()+least(240,power(2,least(failures,5))*10)*interval '1 second' WHERE key=$1`,[stream.key])
        failure=e
        if(await one(db,'SELECT 1 FROM rp_stream WHERE pending IS NOT NULL'))throw e
      }
    }
    if(failure)throw failure
  }finally{db.release(true)}
}
export async function hostedTick(store,rpc,pins,merchant){
  assert.equal(pins.issuer,publisher)
  return publishTick(store,rpc,pins,merchant)
}
