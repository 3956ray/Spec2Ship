import test from 'node:test'
import assert from 'node:assert/strict'
import {ContractFactory,Wallet,id,ZeroHash} from 'ethers'
import {compile} from '../scripts/registry/compile.mjs'
import {withLocalNode} from '../scripts/evm/local-node.mjs'
import {sample,approve} from '../scripts/registry/sample.mjs'

const borrower=Wallet.createRandom()
const subject=borrower.address
const [reg,consumer]=compile()
const factory=(artifact,w)=>new ContractFactory(artifact.abi,artifact.bytecode,w)
const local={skip:process.env.RP_REGISTRY_LOCAL!=='1'}

test('P37 synthetic statements reproduce the two P17 scores without private data',()=>{
  const first=sample(subject,1,5,12345), second=sample(subject,2,8,12360)
  assert.deepEqual([first.entry.score,second.entry.score,second.entry.coverage],[882,941,85])
  assert.equal(first.report.grade,'B')
  assert.notEqual(first.entry.digest,second.entry.digest)
  assert.equal(first.entry.digest,sample(subject,1,5,12345).entry.digest)
  assert.notEqual(first.entry.digest,sample(Wallet.createRandom().address,1,5,12345).entry.digest)
})

test('P37 restrict deployments to ME EVM testnet',local,()=>withLocalNode(async rpc=>{
  const owner=await rpc.getSigner()
  await assert.rejects(factory(reg,owner).deploy(),{code:'CALL_EXCEPTION'})
}))

test('P37 consent, versioning, verification, lender policy and terminal revocation',local,
()=>withLocalNode(async rpc=>{
  const issuer=await rpc.getSigner(0),other=await rpc.getSigner(1)
  const registry=await factory(reg,issuer).deploy()
  await registry.waitForDeployment()
  const lender=await factory(consumer,issuer).deploy(registry.target)
  await lender.waitForDeployment()
  await assert.rejects(factory(consumer,other).deploy(registry.target),{code:'CALL_EXCEPTION'})
  const sign=(e,w=borrower,r=registry.target)=>approve(w,r,issuer.address,e)
  const now=(await rpc.getBlock('latest')).timestamp
  const a=sample(subject,1,1,now+600).entry, b=sample(subject,2,2,now+700).entry
  const publish=(e,s,by=registry)=>by.publish.staticCall(subject,e,s)
  const denied=promise=>assert.rejects(promise,{code:'CALL_EXCEPTION'})
  assert.equal((await registry.lookup(subject))[1],0n)
  assert.equal(await lender.evaluate(subject,1,a.digest),0n)
  await denied(publish(a,await sign(a),registry.connect(other)))
  await denied(publish(a,await sign(a,Wallet.createRandom())))
  await denied(publish(a,await sign(a,borrower,lender.target)))
  await denied(publish({...a,score:1000},await sign(a)))
  for(const change of [{score:1001},{coverage:69},{coverage:101},{digest:ZeroHash},{validUntil:now},
    {observedBlock:999999},{validUntil:now+864000},{revoked:true},{version:2}]){
    const wrong={...a,...change}
    await denied(publish(wrong,await sign(wrong)))
  }
  await (await registry.publish(subject,a,await sign(a))).wait()
  await denied(publish(a,await sign(a)))
  assert.equal(await registry.verify(subject,1,a.digest),true)
  assert.equal(await registry.verify(other.address,1,a.digest),false)
  assert.equal(await lender.evaluate(subject,1,a.digest),1n)
  for(const change of [{digest:a.digest},{observedBlock:1}]){
    const stale={...b,...change}
    await denied(publish(stale,await sign(stale)))
  }
  await (await registry.publish(subject,b,await sign(b))).wait()
  assert.equal(await registry.verify(subject,1,a.digest),false)
  assert.equal(await lender.evaluate(subject,2,id('different')),0n)
  assert.equal(await lender.evaluate(subject,2,b.digest),2n)
  await denied(registry.connect(other).revoke.staticCall(subject,2))
  await denied(registry.revoke.staticCall(subject,1))
  const snap=await rpc.send('evm_snapshot',[])
  await rpc.send('evm_setNextBlockTimestamp',[b.validUntil])
  await rpc.send('evm_mine',[])
  assert.equal((await registry.lookup(subject))[1],2n)
  assert.equal(await lender.evaluate(subject,2,b.digest),0n)
  await rpc.send('evm_revert',[snap])
  await (await registry.revoke(subject,2)).wait()
  const [e,state]=await registry.lookup(subject)
  assert.equal(state,3n)
  assert.equal(e.score,0n)
  assert.equal(await lender.evaluate(subject,2,b.digest),0n)
  await denied(registry.revoke.staticCall(subject,2))
  const third={...b,version:3,observedBlock:3,digest:id('third')}
  await denied(publish(third,await sign(third)))
},400))

test('P37 exact cutoff, subject withdrawal and no cached approvals',local,()=>withLocalNode(async rpc=>{
  const owner=await rpc.getSigner(0), holder=await rpc.getSigner(1)
  const registry=await factory(reg,owner).deploy()
  await registry.waitForDeployment()
  const lender=await factory(consumer,owner).deploy(registry.target)
  await lender.waitForDeployment()
  const e={...sample(holder.address,1,1,(await rpc.getBlock('latest')).timestamp+500).entry,score:900}
  const consent=await approve(holder,registry.target,owner.address,e)
  await (await registry.publish(holder.address,e,consent)).wait()
  const receipt=await (await lender.check(holder.address,1,e.digest)).wait()
  assert.equal(lender.interface.parseLog(receipt.logs[0]).args.decision,2n)
  await (await registry.connect(holder).revoke(holder.address,1)).wait()
  assert.equal(await registry.verify(holder.address,1,e.digest),false)
  assert.equal(await lender.evaluate(holder.address,1,e.digest),0n)
},400))
