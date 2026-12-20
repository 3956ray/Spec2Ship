import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import schedule from '../deploy/harbor/schedule.mjs'
import {path,validDispatch,dispatch,initObserver,publicHealth,enroll} from '../deploy/harbor/observe.mjs'
import {configure} from '../src/commerce/monitoring.mjs'
import {lab} from './lifecycle-fixture.mjs'

test('Cloud schedule is limited to its pinned origin, observation path and minute',async t=>{
  const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const origin='https://spec2ship-passport-m85o.onrender.com',slot=29600000
  const signed=sign('sha256',Buffer.from(['harbor-observe-v1',origin,path,slot].join('\n')),
    {key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
  const now=slot*60000
  assert.ok(validDispatch(origin,slot,signed,publicKey,now))
  assert.ok(!validDispatch(origin+'x',slot,signed,publicKey,now))
  assert.ok(!validDispatch(origin,slot,signed,publicKey,now+181000))
  assert.ok(!validDispatch(origin,slot+1,signed,publicKey,now))
  assert.ok(!validDispatch(origin,slot,signed))
  t.mock.method(Date,'now',()=>now)
  const send=t.mock.method(globalThis,'fetch',async(url,request)=>{
    assert.equal(url,origin+path)
    assert.equal(request.method,'POST')
    assert.equal(request.redirect,'manual')
    assert.ok(validDispatch(origin,request.headers['X-Observation-Slot'],
      request.headers['X-Observation-Signature'],publicKey,now))
    return new Response(null,{status:204})
  })
  const env={CRON_SIGNER:JSON.stringify(privateKey.export({format:'jwk'}))}
  await schedule.scheduled({scheduledTime:now},env)
  await schedule.scheduled({scheduledTime:now-180000},env)
  assert.equal(send.mock.callCount(),1)
})

test('Public probes and order scans persist independently across duplicate ticks and paused leases',
  {skip:process.env.RP_COMMERCE_TEST!=='1'},async t=>{
    const {a,b,id,merchant}=await lab(t)
    await initObserver(a)
    await enroll(a)
    await a.transaction(db=>configure(db,id,true))
    let calls=0
    const scan=async data=>{
      calls++
      return {height:data.protocol.throughHeight,hash:'a'.repeat(64),behind:false,input:data.protocolInput}
    }
    const first=await Promise.all([a,b].map(store=>dispatch(store,merchant,29500000,scan)))
    assert.deepEqual(first.sort(),[false,true])
    assert.equal(calls,3)
    await initObserver(b)
    const status=await publicHealth(a.pool)
    assert.equal(status.protocols.length,2)
    assert.ok(status.protocols.every(r=>r.state==='watching'&&r.scans===1))
    assert.ok(!JSON.stringify(status).includes(id))
    await a.transaction(db=>configure(db,id,false))
    await a.pool.query('UPDATE harbor_probes SET due=now()')
    await assert.rejects(dispatch(b,merchant,29500001,async()=>{throw Error('Unavailable')}))
    const retry=await publicHealth(b.pool)
    assert.ok(retry.protocols.every(r=>r.state==='retrying'&&r.scans===1))
    assert.equal((await a.pool.query('SELECT enabled FROM report_monitors')).rows[0].enabled,false)
  })

test('Guardian backlog checkpoints survive partial completion and stop at the tip',
  {skip:process.env.RP_COMMERCE_TEST!=='1'},async t=>{
    const {a,merchant}=await lab(t)
    await initObserver(a)
    const initial=(await publicHealth(a.pool)).protocols[1].height
    let pages=0
    const scan=async(data,cursor)=>{
      if(data.protocolInput.kind!=='guardian')
        return {height:data.protocol.throughHeight,hash:'b'.repeat(64),behind:false,input:data.protocolInput}
      assert.equal(cursor?.height??initial,initial+pages*5000)
      pages++
      return {height:initial+pages*5000,hash:'c'.repeat(64),behind:pages<10}
    }
    await dispatch(a,merchant,29500000,scan)
    assert.equal(pages,8)
    assert.equal((await publicHealth(a.pool)).protocols[1].state,'catching-up')
    await dispatch(a,merchant,29500001,scan)
    assert.equal(pages,10)
    assert.equal((await publicHealth(a.pool)).protocols[1].state,'watching')
  })
