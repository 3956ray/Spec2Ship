import {test} from 'node:test'
import assert from 'node:assert/strict'
import {lab} from './lifecycle-fixture.mjs'
import {snapshot} from '../scripts/protocol/samples.mjs'
import {collection} from '../src/passport/protocol/index.mjs'
import {demoPair} from '../scripts/delivery/pair.mjs'
import {configure,tick,claim,commit} from '../src/commerce/monitoring.mjs'
import {inbox,current} from '../scripts/commerce/monitor.mjs'
import {one} from '../src/commerce/db.mjs'
import {checkReceipts,checkHubAnchor,discoverPayments,paymentWindow} from '../scripts/protocol/follow.mjs'

const integration=process.env.RP_COMMERCE_TEST==='1'?test:test.skip
const printer=async()=>Buffer.from('%PDF-test-only')
const ready=f=>f.a.pool.query('UPDATE report_monitors SET due=now()')
const state=async f=>(await current(f.ctx,f.original)).value
const enable=f=>f.a.transaction(db=>configure(db,f.id,true))
const hash='a'.repeat(64)
async function guardian(t){
  const input=await snapshot('guardian')
  const old=structuredClone(input)
  old.requests=old.requests.slice(0,1)
  old.history.through=Number(old.requests[0].block.number)
  old.history.events=old.history.events.slice(0,1)
  const initialPair=await demoPair(collection(old),{},printer)
  const f=await lab(t,{guardian:true,initialPair})
  await enable(f)
  return {f,scan:async()=>({input,height:input.history.through,hash,behind:false})}
}
test('P25 vault discovery checks the decision and identity before replay',async()=>{
  const input=await snapshot('guardian'),p=collection(input).protocol
  const {tx,receipt}=input.requests.at(-1)
  const log=receipt.logs.find(l=>l.transactionHash===tx.hash&&l.topics[2]?.endsWith('02'))
  assert.ok(log)
  const discover=(payment,subject=p)=>discoverPayments(subject,+tx.blockNumber,+tx.blockNumber,
    async method=>method==='eth_getLogs'?[payment]:tx)
  assert.deepEqual(await discover(log),[tx.hash])
  assert.deepEqual(await discover(log,{...p,subject:p.identity.owner}),[])
  await assert.rejects(discover({...log,removed:true}))
  await assert.rejects(discover({...log,blockHash:'bad'}))
})
integration('P25 idle Rillo scan advances checkpoint without a sale, version or event',async t=>{
  const f=await lab(t)
  await enable(f)
  const input=await snapshot('agent')
  const result=await tick(f.b,f.merchant,async()=>({input,height:input.report.throughHeight,hash,behind:false}))
  assert.equal(result.change,null)
  assert.equal((await state(f)).monitor.state,'watching')
  await f.b.pool.query("UPDATE report_monitors SET checked=now()-interval '8 minutes'")
  assert.equal((await state(f)).monitor.state,'stale')
  assert.deepEqual((await inbox(f.ctx)).items,[])
})
integration('P26 only one worker publishes the two denials and revocation, signed inbox survives disconnect',async t=>{
  const {f,scan}=await guardian(t)
  const results=await Promise.all([f.a,f.b].map(store=>tick(store,f.merchant,scan,{printer})))
  assert.equal(results.filter(x=>x?.change).length,1)
  const {items:[item]}=await inbox(f.ctx)
  assert.equal(item.scoreChanged,false)
  assert.equal(item.score.points,null)
  assert.equal(item.observation.added,3)
  assert.match(item.observation.summary,/拦截 2/)
  assert.equal((await state(f)).latestEdition,2)
  assert.equal((await inbox(f.ctx)).items[0].id,item.id)
  assert.equal((await f.request('/api/commerce/alerts',f.finance)).status,403)
  assert.deepEqual((await inbox({...f.ctx,buyer:f.other})).items,[])
  await ready(f)
  const again=await tick(f.a,f.merchant,scan,{printer})
  assert.equal(again.change,null)
  assert.equal((await f.a.pool.query('SELECT kind FROM ledger')).rowCount,1)
  assert.equal((await f.a.pool.query('SELECT id FROM orders')).rowCount,1)
})
integration('P27 abandoned lease, late commit, pause and terminal revocation',async t=>{
  const {f,scan}=await guardian(t)
  const first=await f.a.transaction(claim)
  assert.ok(first.lease)
  assert.equal(await f.b.transaction(claim),undefined)
  await f.a.pool.query("UPDATE report_monitors SET deadline=now()-interval '1 second'")
  assert.ok((await tick(f.b,f.merchant,scan,{printer})).change)
  await assert.rejects(f.a.transaction(db=>commit(db,f.merchant,first,{})))
  await f.a.transaction(db=>configure(db,f.id,false))
  assert.equal((await state(f)).monitor.state,'paused')
  await enable(f)
  const job=await f.a.transaction(claim)
  await f.change('revoked',job.head)
  await assert.rejects(f.b.transaction(db=>commit(db,f.merchant,job,{})))
  assert.equal((await state(f)).monitor,undefined)
  await assert.rejects(enable(f))
})
integration('P27 incomplete source and print failure retain cursor and permit retry',async t=>{
  const {f,scan}=await guardian(t)
  const partial=structuredClone(await scan())
  partial.input.history.available=false
  for(const fail of [()=>{throw Error('Checkpoint changed')},async()=>partial,scan]){
    await assert.rejects(tick(f.a,f.merchant,fail,{printer:()=>{throw Error('printer')}}))
    assert.equal((await state(f)).monitor.state,'retrying')
    assert.equal((await state(f)).monitor.height,5769479)
    assert.equal((await inbox(f.ctx)).items.length,0)
    assert.equal(await f.b.transaction(claim),undefined)
    await ready(f)
  }
  await tick(f.b,f.merchant,scan,{printer})
  assert.equal((await one(f.a.pool,'SELECT failures FROM report_monitors')).failures,0)
})

integration('P26 standalone revocation advances only to its verified block without waiting for payment',async t=>{
  const {f}=await guardian(t)
  const input=await snapshot('guardian')
  input.requests=input.requests.slice(0,1)
  const height=Number(input.history.events.at(-1).block.number)
  input.history.through=height
  input.history.endEvent='revocation'
  await tick(f.a,f.merchant,async()=>({height,hash,input,behind:true}),{printer})
  const {items:[item]}=await inbox(f.ctx)
  assert.equal(item.observation.added,1)
  assert.match(item.observation.summary,/授权已撤销/)
  assert.equal((await state(f)).latestHeight,height)
  input.history.through++
  assert.throws(()=>collection(input))
})
integration('P27 fail after version and event creation rolls back, then new worker publishes once',async t=>{
  const {f,scan}=await guardian(t)
  await f.a.pool.query(`CREATE FUNCTION fail_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'checkpoint unavailable'; END $$;
    CREATE TRIGGER simulated_outage BEFORE UPDATE OF checked ON report_monitors
    FOR EACH ROW EXECUTE FUNCTION fail_once()`)
  await assert.rejects(tick(f.a,f.merchant,scan,{printer}),/checkpoint unavailable/)
  assert.equal((await state(f)).latestEdition,1)
  assert.equal((await inbox(f.ctx)).items.length,0)
  assert.equal((await f.b.pool.query('SELECT digest FROM artifacts')).rowCount,1)
  await f.b.pool.query('DROP TRIGGER simulated_outage ON report_monitors')
  await ready(f)
  await tick(f.b,f.merchant,scan,{printer})
  assert.equal((await inbox(f.ctx)).items.length,1)
})
integration('P27 stale worker cannot overwrite a newer lease even at the same edition',async t=>{
  const {f}=await guardian(t)
  const first=await f.a.transaction(claim)
  await f.a.pool.query("UPDATE report_monitors SET deadline=now()-interval '1 second'")
  const next=await f.b.transaction(claim)
  await assert.rejects(f.a.transaction(db=>commit(db,f.merchant,first,{})),/任务已失效/)
  assert.equal((await one(f.a.pool,'SELECT lease FROM report_monitors')).lease,next.lease)
})

test('P25 legacy Hub snapshots must still match the original block response',async()=>{
  const input=await snapshot('agent')
  const {source}=JSON.parse(Buffer.from(input.evidence,'base64')).discovery.snapshot
  checkHubAnchor(input,{source})
  assert.throws(()=>checkHubAnchor(input,{source:{...source,responseSha256:hash}}),/Original block changed/)
})
test('P25 historical page detects delayed logs even after a newer request',async()=>{
  const input=await snapshot('guardian'),p=collection(input).protocol
  const {tx,receipt}=input.requests[1]
  const log=receipt.logs.find(l=>l.topics[2]?.endsWith('02'))
  const rpc=async method=>method==='eth_getLogs'?[log]:tx
  const at=+tx.blockNumber
  assert.deepEqual(await paymentWindow(p,at,at,rpc),[])
  await assert.rejects(paymentWindow(p,at,at,async()=>[]),/Missing historical/)
  p.rows.splice(1,1)
  assert.deepEqual(await paymentWindow(p,at,at,rpc),[tx.hash])
})
integration('P27 incorrect publishing authority cannot issue an update',async t=>{
  const {f,scan}=await guardian(t)
  await assert.rejects(tick(f.b,{signer:{address:f.buyer.payer}},scan,{printer}),/签名/)
  assert.equal((await state(f)).latestEdition,1)
})

integration('P25/P27 indexed denial missing from receipt retries the same checkpoint and later counts both blocks',async t=>{
  const {f,scan}=await guardian(t)
  const good=await scan()
  const {receipt,tx}=good.input.requests.at(-1)
  const denial=receipt.logs.find(l=>l.topics[2]?.endsWith('02'))
  const decisions=new Map()
  await discoverPayments(collection(good.input).protocol,+tx.blockNumber,+tx.blockNumber,
    async method=>method==='eth_getLogs'?[denial]:tx,decisions)
  assert.equal(decisions.size,1)
  for(const key of ['logIndex','data','blockHash','transactionIndex','topics']){
    const bad=structuredClone(good.input)
    bad.requests.at(-1).receipt.logs.find(l=>l.logIndex===denial.logIndex)[key]=key==='topics'?[]:'0xdead'
    assert.throws(()=>checkReceipts(bad,decisions),/Indexed event/)
  }
  const bad=structuredClone(good)
  bad.input.requests.at(-1).receipt.logs=receipt.logs.filter(l=>l.logIndex!==denial.logIndex)
  assert.throws(()=>checkReceipts(bad.input,decisions),/Indexed event/)
  await assert.rejects(tick(f.a,f.merchant,async()=>bad,{printer}),/回执待核/)
  assert.equal((await state(f)).monitor.height,5769479)
  assert.equal((await inbox(f.ctx)).items.length,0)
  await ready(f)
  checkReceipts(good.input,decisions)
  await tick(f.b,f.merchant,scan,{printer})
  const box=await inbox(f.ctx)
  assert.equal(box.items.length,1)
  assert.match(box.items[0].observation.summary,/拦截 2/)
})
