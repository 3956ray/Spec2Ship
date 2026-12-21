import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {ContractFactory,Wallet,keccak256,id} from 'ethers'
import {compile,interfaces} from '../scripts/assessment/compile.mjs'
import abi from '../src/assessment/abi.json' with {type:'json'}
import {testToken} from '../scripts/me-payment/compile.mjs'
import {withLocalNode} from '../scripts/evm/local-node.mjs'
import first from '../fixtures/protocol/feed/h5792424.json' with {type:'json'}
import second from '../fixtures/protocol/feed/h5792425.json' with {type:'json'}
import {connect} from '../src/commerce/db.mjs'
import {accounts} from '../src/passport/protocol/config.mjs'
import {initFeed} from '../src/feed/store.mjs'
import {anchor} from '../src/assessment/chain.mjs'
import {privateView,publicView} from '../src/assessment/read.mjs'
import {assessmentTick} from '../src/assessment/worker.mjs'
import {orgId,keyring,pack,target,verifyPrivate,scoreInput,outcome} from '../src/assessment/private.mjs'

const start=Math.floor(Date.parse(second.block.time)/1000)+10
const keys=keyring(randomUUID())
const subject=accounts.agent
test('P43 sealed target binds scope, lender, epoch, ticket and actual Hub input',()=>{
  const p={org:orgId('Demo'),oracle:'a',lender:'b'}
  const packet=pack(p,1,subject,keys.publicKey)
  const open=(epoch,ticket)=>target(keys,p,{epoch,ticket},packet.box)
  assert.equal(open(1,packet.ticket).subject,subject)
  assert.throws(()=>open(2,packet.ticket))
  assert.throws(()=>open(1,id('other')))
  assert.throws(()=>pack(p,1,accounts.rillo,keys.publicKey),/Outside independent demo/)
  const unapproved=keys.seal([400,p.oracle,p.lender,p.org,1,packet.ticket,accounts.rillo,id('salt')])
  assert.throws(()=>target(keys,p,{epoch:1,ticket:packet.ticket},unapproved),/Outside independent demo/)
  assert.throws(()=>scoreInput(first.input,accounts.keeper))
  assert.deepEqual([null,0,89.9,90,100].map(outcome),[0,1,1,2,2])
})
test('P41–44 institution, escrow, recovered callback, signed score, renewal and revocation',
  {skip:process.env.RP_ASSESSMENT_DB!=='1'},async t=>withLocalNode(async rpc=>{
  const schema='rp25_oracle_'+randomUUID().replaceAll('-','')
  const store=connect({schema})
  await store.migrate()
  const db=store.pool
  t.after(async()=>{await db.query('DROP SCHEMA '+schema+' CASCADE');await store.close()})
  await initFeed(db)
  const owner=await rpc.getSigner(),agent=await rpc.getSigner(1),signer=Wallet.createRandom()
  const real=Date.now.bind(Date),offset=real()-start*1000
  t.mock.method(Date,'now',()=>real()-offset)
  await rpc.send('anvil_setBalance',[signer.address,'0x10000000000000000'])
  const artifacts=compile()
  assert.deepEqual(interfaces(artifacts),abi)
  const [a,b,c]=artifacts
  const deploy=async (x,...args)=>(await new ContractFactory(x.abi,x.bytecode,owner).deploy(...args)).waitForDeployment()
  const token=await deploy(testToken(),owner.address),reg=await deploy(a)
  const merchant=(await rpc.getSigner(2)).address
  const oracle=await deploy(b,reg.target,token.target,signer.address,merchant)
  const loan=await deploy(c,oracle.target)
  const code=async x=>keccak256(await rpc.getCode(x.target))
  const g={org:'Harbor-Lab',payer:owner.address,role:'buyer'}
  const pins={org:orgId(g.org),payer:g.payer,issuer:signer.address,merchant,asset:token.target,assetHash:await code(token),
    registry:reg.target,oracle:oracle.target,lender:loan.target,
    deployments:await Promise.all([reg,oracle,loan].map(async x=>({codeHash:await code(x)})))}
  const mine=()=>rpc.send('anvil_mine',['0x3'])
  const tx=async p=>(await p).wait()
  const packet=()=>Object.values(pack(pins,1,subject,keys.publicKey))
  const args=packet()
  await assert.rejects(loan.requestAssessment(...args))
  await tx(reg.grant(loan.target,pins.org,owner.address,start+300000,6))
  await tx(token.approve(oracle.target,60000))
  const client=loan.connect(agent)
  await assert.rejects(client.requestAssessment(...args))
  await tx(loan.delegate(agent.address,2))
  await tx(client.requestAssessment(...args))
  await assert.rejects(client.requestAssessment(...args))
  assert.equal(await token.balanceOf(oracle.target),10000n)
  await assert.rejects(oracle.refund(1))
  await assert.rejects(loan.onAssessment(1,1,id('x'),2))
  await mine()
  const ctx=()=>anchor(rpc,pins)
  const view=async()=>publicView(await ctx(),db)
  const read=async grant=>privateView(await ctx(),db,keys,grant,null)
  assert.equal((await view()).request.status,'Pending')
  await assert.rejects(read(g))
  const request=rpc.send.bind(rpc)
  t.mock.method(rpc,'send',(method,args)=>method==='eth_gasPrice'?Promise.resolve('0x64'):request(method,args))
  t.mock.method(rpc,'waitForTransaction',mine)
  const scan=async s=>s.input?{input:second.input,added:1}:{input:first.input,added:0}
  const tick=()=>assessmentTick(store,rpc,pins,{signer},keys,{scan})
  const wake=()=>db.query('UPDATE assessment_jobs SET due=now()')
  const send=rpc.broadcastTransaction.bind(rpc)
  const crash=t.mock.method(rpc,'broadcastTransaction',async raw=>{await send(raw);throw Error('lost response')})
  await assert.rejects(tick(),/lost response/)
  crash.mock.restore()
  await mine()
  await wake()
  await Promise.all([tick(),tick()])
  assert.equal(await token.balanceOf(merchant),10000n)
  assert.equal((await read(g)).score,85.8)
  assert.equal((await view()).request.meets,false)
  const before=await read(g)
  await assert.rejects(read({...g,role:'finance'}))
  await assert.rejects(read({...g,org:'Other'}))
  await tx(client.subscribeMonitoring(1,0))
  await assert.rejects(loan.subscribeMonitoring(1,0))
  await assert.rejects(client.requestAssessment(...packet()))
  await mine()
  await wake()
  await tick()
  const latest=await read(g)
  assert.equal(latest.score,88.2)
  const r=await oracle.getRequestStatus(1)
  assert.throws(()=>verifyPrivate(before.proof,pins,r,1))
  assert.throws(()=>verifyPrivate({...latest.proof,value:{...latest.proof.value,score:90}},pins,r,1))
  assert.equal(await token.balanceOf(merchant),20000n)
  const v=await view()
  assert(!JSON.stringify(v).includes(subject)&&!JSON.stringify(v).includes('88.2'))
  assert.equal(v.request.checks,2)
  assert(v.request.monitoring)
  const older=await ctx()
  await tx(loan.cancelMonitoring(1))
  await assert.rejects(publicView(older,db),/Awaiting confirmations/)
  await tx(loan.requestAssessment(...packet()))
  await tx(reg.revoke(loan.target))
  const revoked=await publicView(older,db)
  assert.deepEqual([revoked.institutionActive,revoked.request.status,revoked.request.meets,revoked.request.monitoring],
    [false,'Revoked',null,false])
  await assert.rejects(privateView(older,db,keys,g,1))
  await tx(oracle.refund(2))
  assert.equal(await token.balanceOf(oracle.target),0n)
  assert.deepEqual([...(await loan.evaluate(1))],[false,false])
  await assert.rejects(oracle.refund(2))
  await mine()
  await assert.rejects(privateView(await ctx(),db,keys,g,1))
  assert.equal((await view()).request.status,'Refunded')
  await tx(reg.grant(loan.target,pins.org,owner.address,start+300000,1))
  assert.deepEqual([...(await loan.evaluate(1))],[false,false])
  await tx(loan.requestAssessment(...packet()))
  await rpc.send('evm_increaseTime',[1900])
  await mine()
  await tx(oracle.refund(3))
  assert.equal(await token.balanceOf(owner.address),980000n)
},400,start))
