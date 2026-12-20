// Opt-in isolated public testnet observation. No test payment or wallet access.
import {mkdir,mkdtemp,appendFile,writeFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {lab} from '../../tests/lifecycle-fixture.mjs'
import {configure,tick} from '../../src/commerce/monitoring.mjs'
import {follow} from '../protocol/follow.mjs'
import {snapshot} from '../protocol/samples.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {demoPair} from '../delivery/pair.mjs'
import {current,watch} from './monitor.mjs'
import {checkPair} from '../../src/commerce/proof.mjs'

await mkdir('tmp/soak',{recursive:true})
const dir=await mkdtemp('tmp/soak/run-')
console.log(dir)
const close=[],stop=new AbortController()
const day=86400000
let started,mono
const now=()=>new Date().toISOString()
const log=(name,kind,value={})=>appendFile(dir+'/'+name+'.jsonl',JSON.stringify({at:now(),kind,...value})+'\n',{flush:true})
const remaining=()=>!started?day:Math.max(day-(Date.now()-started),day-(performance.now()-mono))
async function init(name){
  const raw=await snapshot(name==='guardian'?'guardian':'agent',{live:true})
  const initialPair=await demoPair(collection(raw))
  const f=await lab({after:fn=>close.push(fn)},{guardian:name==='guardian',initialPair})
  await writeFile(dir+'/'+name+'.quote.json',JSON.stringify(f.original),{flag:'wx',mode:0o600})
  await f.a.transaction(db=>configure(db,f.id,true))
  const ready=Promise.withResolvers()
  let calls=0
  const seen=new Set()
  async function agent(){
    while(!stop.signal.aborted){
      try{
        await watch(f.ctx,async box=>{
          if(++calls===2)ready.resolve()
          for(const item of box.items){
            const received=now()
            const status=await current(f.ctx,f.original)
            const v=status.value
            assert.equal(item.orderId,f.id)
            assert.equal(v.root,item.proof.value.root)
            assert.ok(v.seq>=item.proof.value.seq)
            if(!seen.has(item.id)){
              await log(name,'received',{received,proof:item.proof,sequence:v.seq})
              seen.add(item.id)
            }
            const ack=await f.post('/alerts/'+item.id+'/ack',{})
            assert.equal(ack.data.read,true)
            await log(name,'ack',{id:item.id})
          }
          if(calls%20===0)await log(name,'listener',{calls})
        },{signal:stop.signal})
      }catch(e){
        if(!stop.signal.aborted){await log(name,'listener-error',{error:e.name});await delay(3000)}
      }
    }
  }
  const listener=agent()
  await ready.promise
  await log(name,'connected',{pin:f.ctx.pin,order:f.id,root:f.root,subject:initialPair.trust.subject})
  async function cycle(){
    let changes=[]
    const t0=Date.now()
    try{
      const r=await tick(f.b,f.merchant,async(data,cursor,opts)=>{
        const batch=await follow(data,cursor,opts)
        if(batch.input){
          const p=collection(batch.input).protocol
          changes=[...p.rows,...p.timeline].filter(x=>x.height>data.protocol.throughHeight)
            .map(({height,time,txHash,action,result})=>({height,time,txHash,action,result}))
        }
        return batch
      })
      if(!r)return
      const v=(await current(f.ctx,f.original)).value
      const {rows:[point]}=await f.a.pool.query('SELECT block_hash FROM report_monitors')
      await log(name,started?'scan':'preflight',{...r,hash:point.block_hash,score:v.latestScore,seq:v.seq,
        elapsedMs:Date.now()-t0,changes})
      if(r.change){
        const {rows:[a]}=await f.a.pool.query('SELECT * FROM artifacts WHERE digest=$1',[v.latestTrust.htmlSha256])
        await checkPair(a.html,a.pdf,v.latestTrust)
        for(const k of ['html','pdf'])await writeFile(dir+'/'+r.change+'.'+k,a[k],{flag:'wx'})
      }
      return r
    }catch(e){
      await log(name,'scan-error',{error:e.name,code:e.code??null,elapsedMs:Date.now()-t0})
    }
  }
  for(;;){
    const current=await cycle()
    if(current&&!current.behind)break
    await delay(1500)
  }
  return {name,cycle,listener,ready:(await current(f.ctx,f.original)).value.monitor}
}
try{
  const both=await Promise.all(['guardian','rillo'].map(init))
  started=Date.now()
  mono=performance.now()
  const window={started:new Date(started).toISOString(),until:new Date(started+day).toISOString(),
    baselines:both.map(x=>x.ready)}
  await writeFile(dir+'/window.json',JSON.stringify(window,null,2),{flag:'wx'})
  console.log(window)
  await Promise.all(both.map(async({name,cycle})=>{
    while(remaining()>0){
      await cycle()
      await delay(Math.max(0,Math.min(3000,remaining())))
    }
    // Drain the confirmation lag, including blocks mined in the last minute.
    let caught=false
    for(let i=0;i<120&&!caught;i++){
      const r=await cycle()
      if(r&&!r.behind&&Date.now()-started>=day+60000)caught=true
      if(!caught)await delay(3000)
    }
    await log(name,'end',{caught,elapsed:performance.now()-mono})
  }))
  await delay(5000)
  stop.abort()
  await Promise.all(both.map(x=>x.listener))
  await writeFile(dir+'/finished.json',JSON.stringify({at:now(),elapsed:performance.now()-mono}))
}finally{
  stop.abort()
  await Promise.allSettled(close.map(fn=>fn()))
}
