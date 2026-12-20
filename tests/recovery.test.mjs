import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Wallet} from 'ethers'
import {randomUUID} from 'node:crypto'
import {signEnvelope} from '../src/commerce/proof.mjs'
import {checkReplica,verifyRecovery} from '../src/commerce/recovery.mjs'

const goal={orderId:randomUUID(),cluster:'124',root:'a'.repeat(64),eventId:randomUUID(),
  seq:2,digest:'b'.repeat(64),height:4929,hash:'c'.repeat(64)}
test('P30 reject lag, divergent series, revoked state and replay pause',()=>{
  const row={...goal,standby:true,synced:true,paused:false,revoked:false,enabled:true}
  checkReplica(row,goal)
  for(const delta of [{synced:null},{synced:false},{paused:true},{standby:false},{cluster:'125'},
    {eventId:randomUUID()},{revoked:true},{enabled:false},{height:4928},{digest:goal.root},{hash:'f'.repeat(64)},{seq:1}])
    assert.throws(()=>checkReplica({...row,...delta},goal))
})
test('P30 require fresh order-bound status and identical signed edition across reconnect',async()=>{
  const signer=Wallet.createRandom(),pin=signer.address
  const previous={htmlSha256:goal.root},latest={htmlSha256:goal.digest}
  const previousScore={points:85.8,grade:'B'},score={points:88.2,grade:'B'}
  const offer=await signEnvelope('quote',{id:goal.orderId,org:'test',trust:previous},signer)
  const status=override=>signEnvelope('report status',{authority:pin,org:'test',orderId:goal.orderId,
    quoteSignature:offer.signature,root:goal.root,state:'superseded',seq:2,monitor:{height:goal.height},
    latestTrust:latest,latestScore:score,score:previousScore,asOf:new Date().toISOString(),nonce:randomUUID(),...override},signer)
  const notification=await signEnvelope('report change',{root:goal.root,id:goal.eventId,seq:2,kind:'refresh',
    latest,previous,previousScore,score,scoreChanged:true,observation:{throughHeight:goal.height}},signer)
  const proof={pin,offer,prior:await status(),restored:await status(),notification,goal}
  assert.equal(verifyRecovery(proof).id,goal.eventId)
  assert.throws(()=>verifyRecovery({...proof,restored:proof.prior}))
  assert.throws(()=>verifyRecovery({...proof,pin:Wallet.createRandom().address}))
  for(const delta of [{seq:1},{orderId:randomUUID()},{state:'revoked'},{latestScore:previousScore},{latestTrust:previous}]){
    const restored=await status(delta)
    assert.throws(()=>verifyRecovery({...proof,restored}))
  }
})
