import assert from 'node:assert/strict'
import {getAddress,id,zeroPadValue} from 'ethers'
import {validateAddress} from '../../scripts/collect-subject.mjs'
import {collection} from '../passport/protocol/index.mjs'
import {accounts,network,rillo} from '../passport/protocol/config.mjs'
import {behaviorPolicy} from '../passport/protocol/behavior.mjs'

export const series=id('Spec2Ship/ME-400/Rillo/public-report/v1')
export const baseline=5792424
export const publisher='0xDFcd9d0BfDabd792772D1ccD20D18E6946121dD8'
export const origin='https://spec2ship-passport-m85o.onrender.com'
export function walletKey(subject) {
  assert.equal(validateAddress(subject).length,41)
  const bits=Array.from(subject.slice(3,-6),c=>
    'qpzry9x8gf2tvdw0s3jn54khce6mua7l'.indexOf(c).toString(2).padStart(5,'0')).join('')
  return zeroPadValue(getAddress('0x'+BigInt('0b'+bits).toString(16).padStart(40,'0')),32)
}

// Rebuild from the original Hub input. There is no score parameter.
export function statement(input,key,epoch,version) {
  assert(input.kind==='rillo'&&!input.external)
  const p=collection(input).protocol
  const pin=JSON.parse(Buffer.from(input.evidence,'base64')).discovery.snapshot
  assert.equal(pin.network,network)
  assert.match(pin.hash,/^[0-9a-f]{64}$/)
  assert.equal(pin.height,p.throughHeight)
  assert.equal(Date.parse(pin.time),Date.parse(p.cutoff))
  assert(!p.partial&&p.name==='Rillo'&&p.rows.some(r=>r.actor===p.subject&&r.contract===rillo))
  if(key===series)assert.equal(p.subject,accounts.agent)
  else assert.equal(walletKey(p.subject),key)
  const {points,grade,weight,version:model}=p.score
  assert.equal(model,behaviorPolicy.version)
  const rated=points!==null
  const historical=key===series&&version===1
  if(historical)assert.equal(pin.height,baseline)
  const evidence=[network,rillo,p.subject,model,pin.height,pin.hash,pin.time,
    p.rows.map(r=>[r.key,r.height,r.txHash,r.result]),p.timeline.map(t=>[t.txHash,t.height,t.action]),
    points,grade,weight]
  const digest=id(JSON.stringify(['RiskPassportFeed/1',key,epoch,version,evidence]))
  return {version,epoch,height:pin.height,checkedAt:Math.floor(Date.parse(pin.time)/1000),
    updatedAt:0,tenths:rated?Math.round(points*10):0,coverage:rated?weight:0,digest,rated,historical}
}
