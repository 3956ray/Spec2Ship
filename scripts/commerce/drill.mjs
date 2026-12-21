// Physical streaming replication using private sockets and disposable clusters only.
import {execFileSync} from 'node:child_process'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {lab} from '../../tests/lifecycle-fixture.mjs'
import {snapshot} from '../protocol/samples.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {demoPair} from '../delivery/pair.mjs'
import {configure,tick} from '../../src/commerce/monitoring.mjs'
import {connect,one} from '../../src/commerce/db.mjs'
import {commerceApi} from '../../web/commerce-api.mjs'
import {client} from './buyer.mjs'
import {current,inbox} from './monitor.mjs'
import {verifyReplica,verifyRecovery} from '../../src/commerce/recovery.mjs'
import {checkPair} from '../../src/commerce/proof.mjs'
import {hubBlock} from '../protocol/follow.mjs'
import {readRillo} from '../protocol/hub.mjs'
import {accounts} from '../../src/passport/protocol/config.mjs'

const target=process.argv[2]??'guardian'
assert.ok(['rillo','guardian'].includes(target))
const guardian=target==='guardian'
const name=guardian?'ME Guardian':'Rillo'
async function replay(){
  if(!guardian){
    const start=await hubBlock(5792424),end=await hubBlock(5792425)
    const old=await readRillo(accounts.agent,undefined,start)
    const input=await readRillo(accounts.agent,undefined,end)
    return {old,input,height:end.height,hash:end.hash}
  }
  const input=await snapshot('guardian')
  const old=structuredClone(input)
  old.requests=old.requests.slice(0,1)
  old.history.through=+old.requests[0].block.number
  old.history.events=old.history.events.slice(0,1)
  const height=input.history.through
  const last=[...input.history.events,...input.requests].find(x=>+x.block.number===height)
  return {input,old,height,hash:last.block.hash}
}
const {input,old,height,hash}=await replay()

const bin=execFileSync('pg_config',['--bindir'],{encoding:'utf8'}).trim()
const base=await mkdtemp('/private/tmp/rp29-')
const env={PATH:process.env.PATH,HOME:base,LC_ALL:'C'}
const exec=(command,...args)=>execFileSync(bin+'/'+command,args,{env,encoding:'utf8',timeout:60000})
const data=x=>base+'/data'+x
const socket=x=>base+'/socket'+x
const port=x=>String(55470+x)
const url=x=>'postgresql://rp_dr@localhost:'+port(x)+'/postgres?host='+encodeURIComponent(socket(x))
const ctl=(x,...args)=>exec('pg_ctl','-D',data(x),'-w',...args)
const running=new Set()
async function start(x){
  await mkdir(socket(x))
  ctl(x,'-o',`-k ${socket(x)} -p ${port(x)} -c listen_addresses=''`,'-l',base+'/pg'+x+'.log','start')
  running.add(x)
}
function stop(x){
  ctl(x,'stop','-m','immediate')
  running.delete(x)
}
let b,api,cleanup
try{
  exec('initdb','-D',data(1),'-U','rp_dr','--auth-local=trust','--auth-host=reject','--no-locale','--encoding=UTF8')
  await start(1)
  exec('pg_basebackup','-D',data(2),'-U','rp_dr','-h',socket(1),'-p',port(1),'-R','-X','stream','--checkpoint=fast')
  await start(2)
  process.env.RP_DATABASE_URL=url(1)
  const initialPair=await demoPair(collection(old))
  const f=await lab({after:fn=>cleanup=fn},{guardian,initialPair})
  const {schema}=await one(f.a.pool,'SELECT current_schema() AS schema')
  b=connect({url:url(2),schema})
  assert.equal((await one(b.pool,'SELECT pg_is_in_recovery() AS standby')).standby,true)
  await f.a.transaction(db=>configure(db,f.id,true))
  const scan=async()=>({input,height,hash,behind:false})
  const initial=await one(f.a.pool,'SELECT pg_current_wal_flush_lsn() AS lsn')
  const waitUntil=Date.now()+30000
  while(!(await one(b.pool,'SELECT pg_last_wal_replay_lsn()>=$1::pg_lsn AS synced',[initial.lsn])).synced){
    assert.ok(Date.now()<waitUntil,'base schema not replicated')
    await delay(50)
  }
  await b.pool.query('SELECT pg_wal_replay_pause()')
  const limit=Date.now()+15000
  while((await one(b.pool,'SELECT pg_get_wal_replay_pause_state() AS state')).state!=='paused'){
    assert.ok(Date.now()<limit,'pause timeout')
    await delay(50)
  }
  const {change}=await tick(f.b,f.merchant,scan)
  assert.ok(change)
  const prior=await current(f.ctx,f.original)
  const {lsn,cluster}=await one(f.a.pool,'SELECT pg_current_wal_flush_lsn() AS lsn,system_identifier::text AS cluster FROM pg_control_system()')
  const goal={lsn,cluster,orderId:f.id,root:f.root,eventId:change,seq:2,digest:prior.value.latestTrust.htmlSha256,height,hash}
  assert.equal((await one(b.pool,'SELECT pg_last_wal_replay_lsn()<$1::pg_lsn AS behind',[lsn])).behind,true)
  await assert.rejects(verifyReplica(b.pool,goal),/备库未追平/)
  await b.pool.query('SELECT pg_wal_replay_resume()')
  const deadline=Date.now()+30000
  while(!(await one(b.pool,'SELECT pg_last_wal_replay_lsn()>=$1::pg_lsn AS synced',[lsn])).synced){
    assert.ok(Date.now()<deadline,'replication timeout')
    await delay(50)
  }
  const counts=()=>one(b.pool,`SELECT (SELECT count(*)::int FROM orders) AS orders,
    (SELECT count(*)::int FROM report_events) AS events,(SELECT count(*)::int FROM ledger) AS charges,
    (SELECT height FROM report_monitors) AS height`)
  const before=await counts()
  assert.deepEqual(before,{orders:1,events:1,charges:1,height})
  await verifyReplica(b.pool,goal)
  const at=new Date().toISOString(),t=performance.now()
  stop(1)
  await assert.rejects(f.a.pool.query('SELECT 1'))
  await verifyReplica(b.pool,goal)
  ctl(2,'promote')
  assert.equal((await one(b.pool,'SELECT pg_is_in_recovery() AS standby')).standby,false)
  const promoteMs=Math.ceil(performance.now()-t)
  api=createServer()
  await once(api.listen(0,'127.0.0.1'),'listening')
  const origin='http://127.0.0.1:'+api.address().port
  api.on('request',commerceApi({store:b,merchant:f.merchant,origin}))
  const ctx={...f.ctx,origin}
  const restored=await current(ctx,f.original)
  assert.equal(restored.value.latestEdition,2)
  const {items}=await inbox(ctx)
  assert.equal(items.length,1)
  assert.equal(items[0].orderId,f.id)
  assert.equal(items[0].id,change)
  const proof={pin:ctx.pin,offer:f.original,prior,restored,notification:items[0].proof,goal}
  const event=verifyRecovery(proof)
  assert.equal(event.scoreChanged,!guardian)
  const pair=await one(b.pool,'SELECT html,pdf FROM artifacts WHERE digest=$1',[goal.digest])
  await checkPair(pair.html,pair.pdf,event.latest)
  assert.equal((await client(origin,ctx.buyer)('/alerts/'+change+'/ack',{})).data.read,true)
  const ackMs=Math.ceil(performance.now()-t)
  assert.equal((await client(origin,ctx.buyer)('/alerts/'+change+'/ack',{})).data.read,true)
  assert.equal((await b.pool.query('SELECT * FROM alert_reads')).rowCount,1)
  await b.pool.query('UPDATE report_monitors SET due=now()')
  assert.equal((await tick(b,f.merchant,scan)).change,null)
  assert.deepEqual((await inbox(ctx)).items,[])
  assert.deepEqual(await counts(),before)
  await mkdir('tmp/soak',{recursive:true})
  const dir=await mkdtemp('tmp/soak/'+target+'-')
  const description=guardian?'核对付款决定，无地址评分':event.previousScore.points+' 分 → '+event.score.points+' 分'
  const record={name:name+' 主备接管与补收',scope:'同机双库历史回放，落后时拒绝切换，追平后断主。'+description,
    result:'通过',seconds:ackMs/1000,at,lsn,promoteMs,ackMs,before,after:await counts(),change,acked:true,
    blockedWhileBehind:true,scoreBefore:event.previousScore,scoreAfter:event.score,dir,pin:ctx.pin}
  await writeFile(dir+'/proof.json',JSON.stringify(proof))
  await writeFile(dir+'/report.pdf',pair.pdf)
  await writeFile(dir+'/report.html',pair.html)
  await writeFile(dir+'/result.json',JSON.stringify(record,null,2))
  console.log(JSON.stringify(record))
}finally{
  api?.closeAllConnections()
  api?.close()
  await b?.close()
  // lab's DROP SCHEMA will fail on the deliberately stopped primary.
  await cleanup?.().catch(e=>{if(!['ECONNREFUSED','ENOENT'].includes(e.code))console.error(e.code)})
  for(const x of running)stop(x)
  if(!running.size&&/^\/private\/tmp\/rp29-[a-zA-Z0-9]+$/.test(base))await rm(base,{recursive:true})
}
