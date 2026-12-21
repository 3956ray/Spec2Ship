import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {ContractFactory,Wallet,keccak256} from 'ethers'
import {compile} from '../scripts/feed/compile.mjs'
import {withLocalNode} from '../scripts/evm/local-node.mjs'
import first from '../fixtures/protocol/feed/h5792424.json' with {type:'json'}
import second from '../fixtures/protocol/feed/h5792425.json' with {type:'json'}
import {connect} from '../src/commerce/db.mjs'
import {authenticateEnvelope} from '../src/commerce/proof.mjs'
import {accounts} from '../src/passport/protocol/config.mjs'
import {series,statement,walletKey} from '../src/feed/model.mjs'
import {publishTick} from '../src/feed/publish.mjs'
import {scanStream} from '../src/feed/source.mjs'
import {inbox,initFeed,history} from '../src/feed/store.mjs'
import {feedRoute} from '../web/feed-api.mjs'

const replay=async stream=>stream.input?scanStream(stream,null,async()=>({
  input:second.input,...second.block,behind:false
})):{input:first.input,added:0}

test('P38 actual Hub repayment changes P17 on two adjacent anchored snapshots',async()=>{
  const a=statement(first.input,series,1,1),b=statement(second.input,series,1,2)
  assert.deepEqual([a.height,b.height,a.tenths,b.tenths,a.coverage,b.coverage],[5792424,5792425,858,882,85,85])
  assert.equal((await replay({input:first.input})).added,1)
  assert.notEqual(walletKey(accounts.agent),series)
  assert.throws(()=>statement(first.input,walletKey(accounts.rillo),1,1))
  assert.throws(()=>statement(second.input,series,1,1))
  assert.throws(()=>statement({...first.input,kind:'guardian'},series,1,1))
  await assert.rejects(scanStream({input:second.input},null,async()=>({input:first.input,...first.block,behind:false})))
})
test('P40 unavailable provider fails closed and concurrent public reads share work',async()=>{
  let calls=0
  const route=feedRoute(null,async()=>{calls++;return new Promise(()=>{})},15)
  const run=async()=>{
    const res={setHeader(){},writeHead(code){assert.equal(code,503)},end(body){assert(!JSON.parse(body).current)}}
    await route({method:'GET'},res)
  }
  await Promise.all([run(),run(),run()])
  assert.equal(calls,1)
})

const start=Math.floor(Date.parse(second.block.time)/1000)
test('P39-P40 independent workers, durable restart, confirmed lender checks and signed tenant ACK',
  {skip:process.env.RP_FEED_DB!=='1'},async t=>withLocalNode(async rpc=>{
  const schema='rp25_feed_'+randomUUID().replaceAll('-','')
  const store=connect({schema})
  await store.migrate()
  t.after(async()=>{await store.pool.query('DROP SCHEMA '+schema+' CASCADE');await store.close()})
  await initFeed(store.pool)
  const owner=await rpc.getSigner(),signer=Wallet.createRandom()
  const real=Date.now.bind(Date),offset=real()-start*1000
  t.mock.method(Date,'now',()=>real()-offset)
  await rpc.send('anvil_setBalance',[signer.address,'0x10000000000000000'])
  const [a,b]=compile()
  const deploy=async (artifact,arg)=>(await new ContractFactory(artifact.abi,artifact.bytecode,owner).deploy(arg)).waitForDeployment()
  const reg=await deploy(a,signer.address),loan=await deploy(b,reg.target)
  const pins={issuer:signer.address,registry:reg.target,lender:loan.target,threshold:90,
    deployments:await Promise.all([reg,loan].map(async x=>({codeHash:keccak256(await rpc.getCode(x.target))})))}
  const merchant={signer},g={org:'Harbor-Lab',role:'buyer'}
  // Match the ME test gas quote while using real mined Anvil receipts.
  const request=rpc.send.bind(rpc)
  t.mock.method(rpc,'send',(method,args)=>method==='eth_gasPrice'?Promise.resolve('0x64'):request(method,args))
  const tick=()=>publishTick(store,rpc,pins,merchant,{scan:replay})
  const poll=()=>inbox(store.pool,g,merchant)
  const wait=t.mock.method(rpc,'waitForTransaction',async()=>{await rpc.send('anvil_mine',['0x2'])})
  const send=rpc.broadcastTransaction.bind(rpc)
  const crash=t.mock.method(rpc,'broadcastTransaction',async raw=>{await send(raw);throw Error('lost response')})
  await assert.rejects(tick(),/lost response/)
  assert.equal((await poll()).items.length,0)
  crash.mock.restore()
  await rpc.send('anvil_mine',['0x2'])
  await Promise.all([tick(),tick()])
  if((await history(store.pool)).length===1)await tick()
  const rows=await history(store.pool)
  assert.deepEqual(rows.map(x=>[x.score,x.decision]),[[85.8,'Unavailable'],[88.2,'Below threshold']])
  assert.equal(wait.mock.callCount(),1)
  const {items}=await poll()
  const {seq,proof}=items[1]
  const v=authenticateEnvelope('registry change',proof,signer.address)
  assert.deepEqual(v.change,{added:1,from:85.8,to:88.2,scoreChanged:true})
  await assert.rejects(inbox(store.pool,{...g,role:'finance'},merchant))
  await assert.rejects(inbox(store.pool,{...g,org:'Other'},merchant))
  await assert.rejects(inbox(store.pool,g,merchant,{seq,digest:rows[0].digest,tx:v.tx}))
  const ack=()=>inbox(store.pool,g,merchant,{seq,digest:v.digest,tx:v.tx})
  const [x,y]=await Promise.all([ack(),ack()])
  assert.deepEqual(x,y)
  assert.equal(authenticateEnvelope('registry ack',x,signer.address).digest,v.digest)
  assert.equal((await poll()).items.length,1)
},400,start))
