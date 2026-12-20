import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {authenticateEnvelope,uuid} from '../../src/commerce/proof.mjs'

const day=86400000
const ms=s=>{
  const t=Date.parse(s)
  assert.ok(Number.isFinite(t),'Invalid observation timestamp')
  return t
}
export function summarize(name,rows,window,asOf,quote){
  const start=ms(window.started),end=ms(window.until)
  assert.equal(end-start,day)
  const connected=rows.filter(x=>x.kind==='connected')
  assert.equal(connected.length,1)
  const [{pin,root,order}]=connected
  assert.ok(ms(connected[0].at)<=start&&uuid(order)&&/^[0-9a-f]{64}$/.test(root))
  const q=authenticateEnvelope('quote',quote,pin)
  assert.ok(q.id===order&&q.trust.htmlSha256===root&&q.trust.subject===connected[0].subject&&
    q.sku===(name==='Rillo'?'rillo':'guardian')&&q.rail==='invoice','Wrong observation order')
  const base=rows.filter(x=>x.kind==='preflight').at(-1)
  assert.ok(base&&!base.behind&&ms(base.at)<=start)
  assert.equal(base.height,window.baselines.find(b=>b.protocol===name).height)
  const scans=rows.filter(x=>x.kind==='scan')
  const cut=Math.min(end,ms(asOf))
  let last=base,prev=start,max=0,errors=0,count=0,actions=0,changes=0
  let advanced=start,high=base.height,stalled=0
  let latest=base.score
  const expected=new Map(),received=new Map(),acks=new Set()
  const times=[]
  for(const r of rows){
    const t=ms(r.at)
    if(t<start)continue
    if(r.kind==='scan-error'||r.kind==='listener-error'){errors++;continue}
    if(r.kind==='received'){
      const proof=authenticateEnvelope('report change',r.proof,pin)
      assert.ok(uuid(proof.id)&&proof.root===root&&proof.seq<=r.sequence&&proof.kind==='refresh')
      assert.ok(!received.has(proof.id)&&ms(r.received)>=ms(proof.createdAt)&&ms(r.received)<=t)
      received.set(proof.id,{proof,t:ms(r.received)})
    }
    if(r.kind==='ack'){
      assert.ok(received.has(r.id)&&received.get(r.id).t<=t,'No matched receipt')
      acks.add(r.id)
    }
    if(r.kind!=='scan')continue
    assert.ok(t>=ms(last.at)&&Number.isSafeInteger(r.height)&&r.height>=last.height&&/^(0x)?[a-f0-9]{64}$/.test(r.hash))
    if(r.height===last.height)assert.equal(r.hash,last.hash)
    if(t<=end&&!r.behind){
      count++
      if(r.height>high){
        stalled=Math.max(stalled,t-advanced)
        advanced=t
        high=r.height
      }
      max=Math.max(max,t-prev)
      prev=t
    }
    const changed=!isDeepStrictEqual(r.score,last.score)
    if(!r.change){
      assert.ok(!changed&&r.seq===last.seq&&!r.changes.length,'Unexplained change')
    }else{
      assert.ok(uuid(r.change)&&r.seq===last.seq+1&&r.changes.length)
      const inside=r.changes.filter(x=>ms(x.time)>=start&&ms(x.time)<end)
      if(inside.length){
        assert.ok(!expected.has(r.change))
        expected.set(r.change,{r,last,inside,changed})
        actions+=inside.length
        latest=r.score
        if(changed&&inside.length===r.changes.length)changes++
      }
    }
    last=r
  }
  let verified=0,acked=0,scoreAcked=0
  for(const [id,{r,last,inside,changed}] of expected){
    const receipt=received.get(id)
    if(!receipt)continue
    const {proof,t}=receipt
    assert.equal(proof.observation.protocol,name)
    assert.equal(proof.observation.throughHeight,r.height)
    assert.equal(proof.observation.added,r.changes.length)
    assert.equal(proof.seq,r.seq)
    assert.deepEqual(proof.score,r.score)
    assert.deepEqual(proof.previousScore,last.score)
    assert.equal(proof.scoreChanged,changed)
    assert.ok(inside.every(x=>ms(x.time)<=ms(proof.createdAt)&&ms(x.time)<=t),'Invalid event time')
    verified++
    if(acks.has(id)){
      acked++
      if(changed&&inside.length===r.changes.length)scoreAcked++
    }
    times.push(t-Math.min(...inside.map(x=>ms(x.time))))
  }
  const finish=rows.find(x=>x.kind==='end')
  const drained=!!finish&&finish.caught&&finish.elapsed>=day&&ms(finish.at)>=end&&
    ms(last.at)>=end+60000&&!last.behind
  max=Math.max(max,cut-prev)
  stalled=Math.max(stalled,cut-advanced)
  return {name,scans:count,errors,initialHeight:base.height,height:last.height,
    maxGapSeconds:Math.ceil(max/1000),newActions:actions,scoreChanges:changes,expected:expected.size,
    received:verified,acked,scoreAcked,latencySeconds:times.length?Math.max(...times)/1000:null,
    initialScore:base.score.points,latestScore:latest.points,maxStallSeconds:Math.ceil(stalled/1000),
    continuous:count>0&&max<=300000&&stalled<=300000&&(cut<end||drained)&&high>base.height,
    drained,drainScans:scans.filter(x=>ms(x.at)>end).length,
    listenerMarks:rows.filter(x=>x.kind==='listener'&&ms(x.at)>=start&&ms(x.at)<=end).length}
}

export async function buildSummary(dir,drills=[]){
  const read=file=>readFile(join(dir,file),'utf8')
  const window=JSON.parse(await read('window.json'))
  const done=await read('finished.json').then(JSON.parse,e=>{if(e.code!=='ENOENT')throw e})
  const asOf=done?.at??new Date().toISOString()
  const protocols=[]
  for(const [file,name] of [['rillo','Rillo'],['guardian','ME Guardian']]){
    const rows=(await read(file+'.jsonl')).trim().split('\n').map(s=>JSON.parse(s))
    protocols.push(summarize(name,rows,window,asOf,JSON.parse(await read(file+'.quote.json'))))
  }
  return {started:window.started,until:window.until,asOf,finished:!!done&&done.elapsed>=day&&ms(asOf)>=ms(window.until)
    &&protocols.every(p=>p.drained),protocols,drills}
}

if(import.meta.main){
  const [dir,...files]=process.argv.slice(2)
  const drills=[]
  for(const file of files){
    const doc=JSON.parse(await readFile(file,'utf8'))
    for(const {name,scope,result,seconds} of doc.drills??[doc])drills.push({name,scope,result,seconds})
  }
  const summary=await buildSummary(dir,drills)
  await writeFile(join(dir,'summary.json'),JSON.stringify(summary,null,2)+'\n')
  console.log(JSON.stringify(summary))
}
