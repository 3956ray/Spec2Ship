// Existing Harbor-Lab buyer session. No treasury access, payments or chain writes.
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {series,publisher,origin} from '../../src/feed/model.mjs'
import {checkAck,checkAlert} from './check.mjs'

const dir='tmp/feed-agent/'
await mkdir(dir,{recursive:true,mode:0o700})
async function request(body){
  const {buyer,pins}=JSON.parse(await readFile('tmp/harbor-operator/profile.json','utf8'))
  assert(buyer.origin===origin&&buyer.org==='Harbor-Lab'&&pins.seller===publisher)
  const r=await fetch(origin+'/api/commerce/registry-alerts'+(body?'':'?scope=public-report'),{method:body?'POST':'GET',
    redirect:'error',signal:AbortSignal.timeout(45000),
    headers:{Authorization:'Bearer '+buyer.token,'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!r.ok)throw Object.assign(Error('Unable to check mailbox'),{code:'HTTP_'+r.status})
  return r.json()
}
async function receive(rpc,row){
  const {seq,proof,receivedAt}=row
  const {v,current}=await checkAlert(rpc,proof)
  const name=dir+v.version
  const ack=await request({seq,digest:v.digest,tx:v.tx})
  checkAck(ack,v)
  await writeFile(name+'.json',JSON.stringify({proof,receivedAt,ack},null,2)+'\n',{mode:0o600,flush:true})
  console.log(JSON.stringify({version:v.version,receivedAt,score:v.score,decision:v.decision,current,
    tx:v.tx,acknowledgedAt:ack.value.acknowledgedAt}))
  return current&&v.change.scoreChanged
}
async function run(rpc){
  let changed=false
  for(const file of await readdir(dir)){
    if(!file.endsWith('.pending'))continue
    const row=JSON.parse(await readFile(dir+file,'utf8'))
    if(!(await readdir(dir)).includes(row.proof.value.version+'.json'))changed=await receive(rpc,row)||changed
  }
  const {items}=await request()
  for(const item of items){
    if(item.proof.value.series!==series)continue
    const row={...item,receivedAt:new Date().toISOString()}
    const file=dir+item.seq+'.pending'
    assert(/^[0-9]+$/.test(item.seq))
    await writeFile(file,JSON.stringify(row),{mode:0o600,flush:true})
    changed=await receive(rpc,row)||changed
  }
  return changed
}
const rpc=testnetRpc()
try{
  const watch=process.argv.includes('--wait')
  const deadline=Date.now()+15*60*1000
  for(;;){
    try{if(await run(rpc)||!watch)break}
    catch(e){
      console.error('Mailbox not confirmed',e.code??e.name)
      if(!watch||e.code==='HTTP_401'||e.code==='ERR_ASSERTION'){process.exitCode=1;break}
    }
    if(Date.now()>=deadline){console.error('No new verified change');process.exitCode=1;break}
    await wait(10000)
  }
}finally{rpc.destroy()}
