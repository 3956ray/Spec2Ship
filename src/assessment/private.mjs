import sodium from 'libsodium-wrappers'
import {hkdfSync} from 'node:crypto'
import {getBytes,hexlify,id,randomBytes} from 'ethers'
import assert from 'node:assert/strict'
import {signEnvelope,authenticateEnvelope} from '../commerce/proof.mjs'
import {validateAddress} from '../../scripts/collect-subject.mjs'
import {accounts} from '../passport/protocol/config.mjs'
import {collection} from '../passport/protocol/index.mjs'
import {statement,walletKey} from '../feed/model.mjs'

await sodium.ready
const encode=x=>Buffer.from(JSON.stringify(x))
export function keyring(seed){
  assert(typeof seed==='string'&&seed.length>=32)
  const key=new Uint8Array(hkdfSync('sha256',Buffer.from(seed),'ME 400','RiskPassport private assessment v1',32))
  const {publicKey,privateKey}=sodium.crypto_box_seed_keypair(key)
  const open=box=>JSON.parse(sodium.to_string(sodium.crypto_box_seal_open(getBytes(box),publicKey,privateKey)))
  return {publicKey:hexlify(publicKey),open,seal:value=>hexlify(sodium.crypto_box_seal(encode(value),publicKey))}
}
export const orgId=org=>id('RP institution 400/'+org)
export const context=(p,epoch,ticket)=>[400,p.oracle,p.lender,p.org,Number(epoch),ticket]
// Only the public Rillo test fixture is approved for this independent demo.
// An institutional mandate never enrolls any other wallet.
export function checkDemoScope(subject){
  if(subject!==accounts.agent)throw Error('Outside independent demo scope')
  assert.equal(validateAddress(subject).length,41)
}
export function pack(pins,epoch,subject,publicKey){
  checkDemoScope(subject)
  const ticket=hexlify(randomBytes(32))
  const payload=[...context(pins,epoch,ticket),subject,hexlify(randomBytes(32))]
  return {ticket,box:hexlify(sodium.crypto_box_seal(encode(payload),getBytes(publicKey)))}
}
export function target(keys,pins,request,box){
  const [chain,oracle,lender,org,epoch,ticket,subject,salt]=keys.open(box)
  assert.deepEqual([chain,oracle,lender,org,epoch,ticket],context(pins,request.epoch,request.ticket))
  assert.match(salt,/^0x[0-9a-f]{64}$/)
  checkDemoScope(subject)
  return {subject,salt}
}
export function scoreInput(input,subject){
  checkDemoScope(subject)
  const fact=statement(input,walletKey(subject),1,1)
  const p=collection(input).protocol
  assert.equal(p.subject,subject)
  return {subject,height:fact.height,cutoff:fact.checkedAt,source:fact.digest,model:p.score.version,
    score:p.score.points,grade:p.score.grade,coverage:fact.coverage,records:p.rows.length,
    dimensions:p.score.dimensions.map(({good,total,weight})=>({good,total,weight}))}
}
export function outcome(score){return score==null?0:score>=90?2:1}
export function fingerprint(v){
  return id(JSON.stringify(['RiskPassport private assessment/1',v.chainId,v.oracle,v.lender,v.org,v.epoch,
    v.ticket,v.id,v.version,v.source,v.salt,v.cutoff,v.height,v.model,v.score,v.grade,v.coverage,v.subject,v.records,
    v.dimensions.map(d=>[d.good,d.total,d.weight])]))
}
export async function issue(pins,job,fact,signer){
  const value={chainId:400,oracle:pins.oracle,lender:pins.lender,org:pins.org,epoch:job.epoch,
    ticket:job.ticket,id:job.id,version:job.version+1,salt:job.salt,...fact}
  value.digest=fingerprint(value)
  value.validUntil=new Date((value.cutoff+3600)*1000).toISOString()
  return signEnvelope('private assessment',value,signer)
}
export function verifyPrivate(proof,pins,r,jobId){
  const v=authenticateEnvelope('private assessment',proof,pins.issuer)
  checkDemoScope(v.subject)
  assert.equal(v.id,jobId)
  assert.deepEqual([v.chainId,v.oracle,v.lender,v.org,v.epoch,v.ticket],context(pins,r.epoch,r.ticket))
  assert.equal(r.consumer,pins.lender)
  assert.equal(v.digest,fingerprint(v))
  assert.equal(v.digest,r.digest)
  assert.equal(v.version,Number(r.version))
  assert.equal(v.height,Number(r.height))
  assert.equal(v.cutoff,Number(r.checkedAt))
  assert.equal(Date.parse(v.validUntil),Number(r.validUntil)*1000)
  assert.equal(outcome(v.score),Number(r.outcome))
  return v
}
