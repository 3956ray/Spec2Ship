import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {Wallet} from 'ethers'
import {summarize} from '../scripts/commerce/soak-summary.mjs'
import {signEnvelope} from '../src/commerce/proof.mjs'
import {withStandby,standbyReader} from '../scripts/protocol/failover.mjs'
import {evm} from '../src/passport/protocol/config.mjs'

const day=86400
const at=s=>new Date(1700000000000+s*1000).toISOString()
const window={started:at(0),until:at(day),baselines:[{protocol:'Rillo',height:1}]}
const wallet=Wallet.createRandom()
const order=randomUUID()
const root='b'.repeat(64)
const quote=await signEnvelope('quote',{id:order,trust:{htmlSha256:root,subject:'test'},sku:'rillo',rail:'invoice'},wallet)
const initial={points:88.2,grade:'B'},next={points:90,grade:'A'}
const scan=n=>({at:at(n),kind:'scan',hash:'a'.repeat(64),height:n+1,seq:1,score:initial,behind:false,changes:[]})
const init=()=>[{at:at(-1),kind:'connected',root,order,subject:'test',pin:wallet.address},
  {...scan(0),kind:'preflight'}]
const summary=(rows,t=day+100)=>summarize('Rillo',rows,window,at(t),quote)
test('P28 continuous scan with no new action cannot prove receipt',()=>{
  const rows=init()
  for(let i=120;i<=day;i+=120)rows.push(scan(i))
  assert.equal(summary(rows).continuous,false)
  rows.push(scan(day+60),{at:at(day+61),kind:'end',elapsed:86461000,caught:true})
  const s=summary(rows)
  assert.ok(s.continuous&&s.drained)
  assert.equal(s.scans,720)
  assert.equal(s.latencySeconds,null)
  assert.equal(s.received,0)
  assert.equal(summary(rows.map(r=>r.kind==='scan'&&r.at<=at(day)?{...r,height:1}:r)).continuous,false)
  rows.splice(3,3)
  assert.equal(summary(rows).continuous,false)
})
test('P28 stale, short, forked and incomplete histories are not accepted',()=>{
  assert.equal(summary([...init(),scan(10)],500).continuous,false)
  assert.equal(summary([...init(),scan(10)],15).drained,false)
  assert.throws(()=>summary([...init(),scan(10),{...scan(10),hash:root}]))
  assert.throws(()=>summary([...init(),scan(10),{...scan(11),height:1}]))
  assert.throws(()=>summary([...init(),{...scan(1),score:next}]))
  assert.throws(()=>summary([]))
})
async function event(time=5){
  const id=randomUUID()
  const value={id,seq:2,root,kind:'refresh',observation:{protocol:'Rillo',throughHeight:11,added:1},
    previousScore:initial,score:next,scoreChanged:true,createdAt:at(9)}
  const proof=await signEnvelope('report change',value,wallet)
  return [...init(),{...scan(10),seq:2,change:id,changes:[{time:at(time)}],score:next},
    {at:at(11),kind:'received',proof,sequence:2,received:at(11)},{at:at(12),kind:'ack',id}]
}
test('P28 tie score and signature to series, event, receipt and ACK',async()=>{
  const rows=await event()
  const s=summary(rows,15)
  assert.equal(s.expected,1)
  assert.equal(s.scoreAcked,1)
  assert.equal(s.latencySeconds,6)
  assert.equal(summary(rows.slice(0,-1),15).acked,0)
  assert.equal(summary(rows.slice(0,-2),15).received,0)
  assert.throws(()=>summary([...rows,rows[3]]))
  assert.throws(()=>summary([{...rows[0],order:randomUUID()},...rows.slice(1)]),/Wrong observation order/)
  assert.throws(()=>summary(rows.map(x=>x.change?{...x,changes:[{time:at(19)}]}:x)),/Invalid event time/)
  rows[3].proof.value.score={points:99,grade:'A'}
  assert.throws(()=>summary(rows))
})
test('P28 historical catchup excluded from the observation window',async()=>{
  const s=summary(await event(-2),15)
  assert.equal(s.newActions+s.scoreChanges+s.received+s.acked,0)
})
test('P29 fail over once on transport failure, never on integrity failure or cancellation',async()=>{
  let attempts=0
  const fallback=()=>++attempts
  const fail=msg=>()=>{throw Error(msg)}
  assert.equal(await withStandby(fail('RPC HTTP 503'),fallback),1)
  for(const reason of ['Checkpoint changed','Unexpected network','Stale head','RPC HTTP 403','Invalid vault log'])
    await assert.rejects(withStandby(fail(reason),fallback))
  await assert.rejects(withStandby(fail('RPC HTTP 503'),fallback,AbortSignal.abort()))
  await assert.rejects(withStandby(fail('RPC HTTP 504'),fail('Checkpoint changed')))
  assert.equal(attempts,1)
})
test('P29 alternate origin pinned to HTTPS and same adapter',()=>{
  for(const u of [evm,'http://other.invalid','https://other.invalid/path','https://a@other.invalid'])
    assert.throws(()=>standbyReader(evm,u))
  const read=standbyReader(evm,'https://other.invalid',x=>x)
  assert.equal(read(evm+'/abc?x=1'),'https://other.invalid/abc?x=1')
  assert.throws(()=>read('https://unexpected.invalid'))
})

test('P29 Rillo retries the entire history scan on a single unavailable index',async()=>{
  const {retryingReader}=await import('../scripts/protocol/failover.mjs')
  const {reader}=await import('../scripts/collect-activity.mjs')
  const {discoverHistory}=await import('../scripts/activity-history.mjs')
  const {accounts,hub}=await import('../src/passport/protocol/config.mjs')
  const empty=()=>Response.json({tx_responses:[],total:'0'})
  let primary=0,backup=0
  const collect=req=>discoverHistory(reader(hub,req),accounts.agent,{},undefined,{snapshot:{height:500}})
  const result=await withStandby(
    ()=>collect(retryingReader(async()=>++primary===3?new Response(null,{status:503}):empty())),
    ()=>collect(async()=>{backup++;return empty()}))
  assert.equal(primary,3)
  assert.equal(backup,7)
  assert.ok(result.indexes.every(x=>x.complete))
})
