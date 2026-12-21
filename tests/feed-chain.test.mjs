import test from 'node:test'
import assert from 'node:assert/strict'
import {ContractFactory,id,toUtf8String} from 'ethers'
import {compile} from '../scripts/feed/compile.mjs'
import {withLocalNode} from '../scripts/evm/local-node.mjs'
import {series} from '../src/feed/model.mjs'
const local={skip:process.env.RP_REGISTRY_LOCAL!=='1'}
const denied=p=>assert.rejects(p,{code:'CALL_EXCEPTION'})
test('P38-P40 wallet consent, monotone scores, report isolation, expiry and withdrawal',local,()=>withLocalNode(async rpc=>{
  const issuer=await rpc.getSigner(),owner=await rpc.getSigner(1)
  const deploy=async (b,arg)=>(await new ContractFactory(b.abi,b.bytecode,issuer).deploy(arg)).waitForDeployment()
  const [a,b]=compile(),reg=await deploy(a,issuer.address),loan=await deploy(b,reg.target)
  assert.equal(await reg.REPORT(),series)
  const who=owner.address,key=await reg.keyOf(who),now=(await rpc.getBlock('latest')).timestamp
  const entry={version:1,epoch:1,height:100,checkedAt:now-30,updatedAt:0,expires:now+4100,
    tenths:858,coverage:85,digest:id('unit/1'),rated:true,historical:false}
  const send=async tx=>(await tx).wait()
  const check=(x,c=reg)=>c.publish.staticCall(key,{...entry,...x})
  await denied(check({}))
  await send(reg.connect(owner).enroll(now+7200))
  for(const x of [{epoch:0},{coverage:69},{historical:true},{checkedAt:now-800},{expires:now+8000}])await denied(check(x))
  await denied(check({},reg.connect(owner)))
  await send(reg.publish(series,{...entry,digest:id('unit/archive'),historical:true,expires:now+500}))
  assert.equal((await loan.evaluateReport(id('unit/archive')))[0],false)
  assert.equal(await reg.isValid(who),false)
  await denied(check({digest:id('unit/archive')}))
  await send(reg.publish(key,entry))
  await denied(reg.publish.staticCall(series,{...entry,version:2,height:101,checkedAt:now-20}))
  assert.equal(await reg.getScore(who),858n)
  assert.equal(toUtf8String(await reg.getGrade(who)),'B')
  assert((await reg.getLastUpdated(who))>0n)
  const next={...entry,version:2,height:101,checkedAt:now-20,tenths:882,digest:id('unit/2')}
  for(const x of [{version:1},{height:99},{digest:entry.digest}])await denied(check({...next,...x}))
  await send(reg.publish(key,next))
  assert.equal((await loan.evaluate(who,entry.digest))[0],false)
  assert.deepEqual([...(await loan.evaluate(who,next.digest))],[true,false])
  await rpc.send('evm_increaseTime',[3600]);await rpc.send('evm_mine',[])
  assert.equal(await reg.state(key),4n)
  await denied(reg.getScore(who))
  await rpc.send('evm_increaseTime',[600]);await rpc.send('evm_mine',[])
  assert.equal(await reg.state(key),2n)
  await send(reg.connect(owner).withdraw())
  assert.equal(await reg.state(key),3n)
  await send(reg.connect(owner).enroll(now+9500))
  assert.equal(await reg.verify(who,next.digest),false)
  const refresh={...next,version:3,checkedAt:now+4200,expires:now+5000,height:103,digest:id('unit/3')}
  await denied(check(refresh))
  await send(reg.publish(key,{...refresh,epoch:3}))
  await send(reg.revoke(key))
  assert.equal((await loan.evaluate(who,refresh.digest))[0],false)
},400))

test('P39 same-block withdrawal still reconciles the mined publication as unavailable',local,
()=>withLocalNode(async rpc=>{
  const {confirm}=await import('../src/feed/chain.mjs')
  const {keccak256}=await import('ethers')
  const [a,b]=compile()
  const issuer=await rpc.getSigner(),owner=await rpc.getSigner(1)
  const deploy=async (x,arg)=>(await new ContractFactory(x.abi,x.bytecode,issuer).deploy(arg)).waitForDeployment()
  const reg=await deploy(a,issuer.address),loan=await deploy(b,reg.target)
  const key=await reg.keyOf(owner.address),now=(await rpc.getBlock('latest')).timestamp
  await (await reg.connect(owner).enroll(now+7200)).wait()
  const entry={version:1,epoch:1,height:1,checkedAt:now-5,updatedAt:0,expires:now+3600,
    tenths:858,coverage:85,digest:id('local/withdraw'),rated:true,historical:false}
  await rpc.send('evm_setAutomine',[false])
  const tx=await reg.publish(key,entry,{gasPrice:5000000000n})
  const withdraw=await reg.connect(owner).withdraw({gasPrice:3000000000n})
  await rpc.send('anvil_mine',['0x3'])
  const receipt=await rpc.getTransactionReceipt(tx.hash)
  assert.equal(receipt.blockHash,(await rpc.getTransactionReceipt(withdraw.hash)).blockHash)
  const pins={issuer:issuer.address,registry:reg.target,lender:loan.target,threshold:90,
    deployments:await Promise.all([reg,loan].map(async x=>({codeHash:keccak256(await rpc.getCode(x.target))})))}
  const event=await confirm(rpc,pins,{key,entry,tx:tx.hash,mode:'monitor'})
  assert.deepEqual([event.status,event.verified,event.score,event.decision],['Revoked',false,null,'Unavailable'])
},400))
