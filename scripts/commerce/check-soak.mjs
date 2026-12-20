// Independent closeout. Only four testnet header reads; never reuse the in-process watcher.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {buildSummary} from './soak-summary.mjs'
import {hubBlock} from '../protocol/follow.mjs'
import {provider} from '../protocol/rpc.mjs'
import {evm} from '../../src/passport/protocol/config.mjs'
import {checkPair} from '../../src/commerce/proof.mjs'

const [dir]=process.argv.slice(2)
const load=file=>readFile(join(dir,file))
const report=await buildSummary(dir)
assert.ok(report.finished,'Observation not complete')
const rpc=provider(evm)
assert.equal(+await rpc('eth_chainId'),400)
const started=Date.parse(report.started),until=Date.parse(report.until)
for(const p of report.protocols){
  const guardian=p.name==='ME Guardian'
  const rows=(await load(guardian?'guardian.jsonl':'rillo.jsonl')).toString().trim().split('\n').map(x=>JSON.parse(x))
  const first=rows.filter(x=>x.kind==='preflight').at(-1)
  const last=rows.filter(x=>x.kind==='scan').at(-1)
  async function timestamp(row){
    if(guardian){
      const block=await rpc('eth_getBlockByNumber',['0x'+row.height.toString(16),false])
      assert.equal(+block.number,row.height)
      assert.equal(block.hash,row.hash)
      return new Date(+block.timestamp*1000).toISOString()
    }
    const block=await hubBlock(row.height)
    assert.equal(block.hash,row.hash)
    return block.time
  }
  const from=await timestamp(first),through=await timestamp(last)
  const covers=Date.parse(from)<=started&&Date.parse(through)>=until
  const marks=rows.filter(x=>x.kind==='listener'&&Date.parse(x.at)>=started&&Date.parse(x.at)<=until)
  const times=[started,...marks.map(x=>Date.parse(x.at)),until]
  const maxMarkSeconds=Math.ceil(Math.max(...times.slice(1).map((t,i)=>t-times[i]))/1000)
  for(const row of rows.filter(x=>x.kind==='received')){
    const v=row.proof.value
    await checkPair(await load(v.id+'.html'),await load(v.id+'.pdf'),v.latest)
  }
  const delivery=p.expected===0?'not-triggered':p.expected===p.acked?'acknowledged':'pending'
  console.log(JSON.stringify({name:p.name,first:first.height,last:last.height,from,through,covers,
    maxMarkSeconds,delivery,scoreAcked:p.scoreAcked}))
  if(!p.continuous||!covers||maxMarkSeconds>1200||delivery==='pending'||p.scoreChanges!==p.scoreAcked)
    process.exitCode=1
}
