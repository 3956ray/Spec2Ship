import test from 'node:test'
import assert from 'node:assert/strict'
import {makeRegistryRoute} from '../web/registry-api.mjs'

async function send(route,method='GET') {
  const result={code:200}
  await route({method},{
    setHeader(k,v){result[k]=v},
    writeHead(code){result.code=code},
    end(body){result.body=JSON.parse(body)}
  })
  return result
}

test('one pinned read serves concurrent visitors without a signer',async()=>{
  let reads=0
  const route=makeRegistryRoute(async pins=>{
    reads++
    return pins.steps.at(-1)
  })
  assert.equal((await send(route,'POST')).code,405)
  assert.equal(reads,0)
  const visitors=await Promise.all(Array.from({length:25},()=>send(route)))
  assert.equal(reads,1)
  for(const res of visitors){
    assert.equal(res.code,200)
    assert.equal(res['Cache-Control'],'no-store')
    assert.equal(res.body.status,'Revoked')
    assert.equal(res.body.score,null)
  }
})

test('timeout, RPC failure and historical active snapshot cannot stand in for live status',async()=>{
  for(const read of [()=>new Promise(()=>{}),()=>{throw Error('transport detail')},pins=>pins.steps[1]]){
    const res=await send(makeRegistryRoute(read,25))
    assert.equal(res.code,503)
    assert.deepEqual(res.body,{error:'Live verification unavailable.'})
  }
})

test('a stalled provider is released and cannot overwrite the next successful read',async()=>{
  let calls=0,aborted=false,finish
  const route=makeRegistryRoute((pins,signal)=>{
    if(++calls>1)return pins.steps.at(-1)
    signal.addEventListener('abort',()=>{aborted=true})
    return new Promise(done=>{finish=done})
  },25,0)
  const failed=await Promise.all([send(route),send(route)])
  assert(failed.every(res=>res.code===503))
  assert(aborted)
  assert.equal(calls,1)
  const recovered=await send(route)
  assert.equal(recovered.code,200)
  assert.equal(recovered.body.status,'Revoked')
  finish(null)
  assert.equal((await send(route)).code,200)
})
