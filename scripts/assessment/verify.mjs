// No credentials, sends, or private address material are required for replay.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {ContractFactory,Interface} from 'ethers'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {compile} from './compile.mjs'
import {anchor,confirmed,inspect} from '../../src/assessment/chain.mjs'
import {meTestnet} from '../../src/commerce/me-testnet.mjs'
import {publisher} from '../../src/feed/model.mjs'
import {orgId} from '../../src/assessment/private.mjs'
import p from '../../src/assessment/deployment.json' with {type:'json'}

const rpc=testnetRpc()
async function receipt(hash,from,to){
  const tx=await rpc.getTransactionReceipt(hash)
  assert(tx?.status===1&&tx.from===from&&tx.to===to)
  assert.equal((await rpc.getBlock(tx.blockNumber)).hash,tx.blockHash)
  return tx
}
const erc=new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)',
  'event Approval(address indexed owner,address indexed spender,uint256 value)'])
function event(tx,contract,name){
  const logs=tx.logs.filter(l=>l.address===contract.target).map(l=>contract.interface.parseLog(l)).filter(l=>l?.name===name)
  assert.equal(logs.length,1)
  return [...logs[0].args]
}
const token={target:p.asset,interface:erc}
async function deployment(){
  const ctx=await anchor(rpc,p)
  const {registry,oracle,lender}=ctx
  assert.deepEqual([p.asset,p.assetHash,p.merchant,p.payer,p.issuer,p.org],
    [meTestnet.asset,meTestnet.codeHash,meTestnet.payTo,meTestnet.payer,publisher,orgId('Harbor-Lab')])
  const args=[[],[p.registry,p.asset,p.issuer,p.merchant],[p.oracle]]
  for(const [i,b] of compile().entries()){
    const record=p.deployments[i]
    assert.equal(record.name,b.name)
    const tx=await receipt(record.tx,p.grant.admin,null)
    assert.equal(tx.blockNumber,record.block)
    assert.equal(tx.contractAddress,[registry,oracle,lender][i].target)
    assert.equal(tx.contractAddress,record.address)
    const factory=new ContractFactory(b.abi,b.bytecode)
    assert.equal((await rpc.getTransaction(record.tx)).data,(await factory.getDeployTransaction(...args[i])).data)
  }
  assert.equal(await registry.admin(),p.grant.admin)
  const grant=await receipt(p.grant.tx,p.grant.admin,p.registry)
  assert.equal(grant.blockNumber,p.grant.block)
  assert.deepEqual(event(grant,registry,'Mandated'),[p.lender,p.org,1n,p.payer,BigInt(p.grant.until),4n])
  console.log('ME 400 deployments and mandate verified',ctx.block.number,'active',ctx.active)
  return ctx
}

async function verify(ctx,e){
  const {oracle,lender}=ctx
  const agent=p.grant.agent
  const approval=await receipt(e.approve,p.payer,p.asset)
  assert.deepEqual(event(approval,token,'Approval'),[p.payer,p.oracle,20000n])
  const delegate=await receipt(e.delegate,p.payer,p.lender)
  assert.deepEqual(event(delegate,lender,'AgentChanged'),[agent,1n,2n])
  const request=await receipt(e.request,agent,p.lender)
  assert.equal(e.id,1)
  const id=BigInt(e.id)
  const initial=await inspect(await anchor(rpc,p,request.blockNumber),e.id)
  assert.equal(initial.r.version,0n)
  assert.deepEqual(event(request,oracle,'Requested'),[id,p.lender,initial.r.ticket])
  assert.deepEqual(event(request,token,'Transfer'),[p.payer,p.oracle,10000n])
  assert.deepEqual(event(request,oracle,'Paid'),[id,p.payer,10000n,1n])
  const sub=await receipt(e.subscribe,agent,p.lender)
  assert.deepEqual(event(sub,oracle,'Paid'),[id,p.payer,10000n,2n])
  assert.deepEqual(event(sub,token,'Transfer'),[p.payer,p.merchant,10000n])
  const end=(await rpc.getBlock(sub.blockNumber)).timestamp+86400
  assert.deepEqual(event(sub,oracle,'Monitoring'),[id,BigInt(end)])
  assert.equal(e.monitorUntil,new Date(end*1000).toISOString())
  assert.equal(e.callbacks.length,2)
  let prev=request.blockNumber,height=0
  for(const [i,v] of e.callbacks.entries()){
    const tx=await receipt(v.tx,p.issuer,p.oracle)
    assert(tx.blockNumber>prev&&tx.blockNumber===v.block)
    assert(i?tx.blockNumber>sub.blockNumber:tx.blockNumber<sub.blockNumber)
    const anchored=await anchor(rpc,p,v.block)
    const {r}=await inspect(anchored,e.id)
    assert.deepEqual([Number(r.version),r.digest,Number(r.height),Number(r.outcome)],
      [i+1,v.digest,v.height,v.outcome])
    assert(v.height>height&&v.outcome>0)
    assert(await oracle.verifyAssessment(id,v.digest,anchored.at))
    assert.deepEqual([...(await lender.evaluate(id,anchored.at))],[true,v.outcome===2])
    const args=[e.id,i+1,v.digest,v.height,Number(r.checkedAt),v.outcome]
    assert.equal((await confirmed(ctx,v.tx,{args})).block,v.block)
    if(i===0)assert.deepEqual(event(tx,token,'Transfer'),[p.oracle,p.merchant,10000n])
    else assert(!tx.logs.some(l=>l.address===p.asset))
    height=v.height
    prev=v.block
  }
  const live=await inspect(ctx,e.id)
  assert(!await oracle.verifyAssessment(id,e.callbacks[0].digest))
  console.log('Two receipts verified, 0.02 RPTEST total. Current state',live.status,'subscription',live.monitoring)
}
try{
  const ctx=await deployment()
  if(!process.argv.includes('--deployment-only')){
    await verify(ctx,JSON.parse(await readFile(new URL('../../docs/risk-passport/assessment-run.json',import.meta.url),'utf8')))
  }
}finally{rpc.destroy()}
