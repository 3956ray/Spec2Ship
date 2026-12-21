import assert from 'node:assert/strict'
import {readRillo} from '../../scripts/protocol/hub.mjs'
import {hubBlock} from '../../scripts/protocol/follow.mjs'
import {resilientFollow} from '../../scripts/protocol/failover.mjs'
import {readPublic} from '../../scripts/protocol/rpc.mjs'
import {evaluateScan} from '../commerce/monitoring.mjs'
import {collection} from '../passport/protocol/index.mjs'
import {baseline,series,statement} from './model.mjs'

export async function atHeight(subject,height,signal){
  const read=(url,opts={})=>readPublic(url,{...opts,signal:opts.signal?AbortSignal.any([opts.signal,signal]):signal})
  const block=await hubBlock(height,read)
  if(height===baseline)assert.equal(block.hash,'21bae79616b7cc96994f0085e6eb9d37e1df48ea23270c12c01863838a7fa822')
  const input=await readRillo(subject,read,block)
  assert.equal((await hubBlock(height,read)).hash,block.hash)
  return input
}
export async function scanStream(stream,signal,scan=resilientFollow){
  if(!stream.input){
    const height=stream.key===series?baseline:(await hubBlock('latest')).height-6
    return {input:await atHeight(stream.subject,height,signal),added:0}
  }
  const data=collection(stream.input)
  const batch=await scan(data,null,{signal})
  const result=evaluateScan(data,{height:data.protocol.throughHeight,protocol:'Rillo'},batch)
  assert(!result.behind&&batch.hash===JSON.parse(Buffer.from(batch.input.evidence,'base64')).discovery.snapshot.hash)
  return {input:batch.input,added:result.observation?.added??0}
}

export function proposal(stream,scan,chain,now){
  const {view,grant,r}=chain
  assert.equal(stream.version,view.version)
  if(stream.version)assert.equal(stream.digest,view.digest)
  if(Number(grant.until)<=now+60)return null
  const entry=statement(scan.input,stream.key,Number(grant.epoch),view.version+1)
  const change=scan.added>0||stream.version===0||Number(r.epoch)!==entry.epoch||r.historical
  if(!change&&now-Number(r.checkedAt)<1800)return null
  if(!entry.historical)assert(entry.checkedAt<=now&&now-entry.checkedAt<480)
  assert(entry.height>Number(r.height))
  entry.expires=Math.min(Number(grant.until),entry.historical?now+900:entry.checkedAt+5400)
  const score=entry.rated?entry.tenths/10:null
  return {key:stream.key,entry,input:scan.input,previous:stream.digest,
    mode:entry.historical?'backfill':change?'monitor':'renewal',
    change:{added:scan.added,from:chain.score,to:score,scoreChanged:stream.version>0&&chain.score!==score}}
}
