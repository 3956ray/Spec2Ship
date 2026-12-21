// No signing or broadcasting. --export builds the public subset from a completed run.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {ContractFactory,Interface,verifyTypedData} from 'ethers'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {hub,hubLink} from '../../src/passport/protocol/config.mjs'
import {sample,model,types} from './sample.mjs'
import {decisions,current} from './read.mjs'
import {compile} from './compile.mjs'

const exporting=process.argv[2]==='--export'
const file='web/registry-evidence.json'
const source=JSON.parse(await readFile(exporting?'tmp/registry-run/complete.json':file,'utf8'))
const {issuer,subject,registry,lender}=source
const builds=compile()
const reg=new Interface(builds[0].abi),loan=new Interface(builds[1].abi)
const rpc=testnetRpc()
const used=new Set()

async function receipt(hash,block,to,abi){
  assert(!used.has(hash))
  used.add(hash)
  const [r,t,b]=await Promise.all([rpc.getTransactionReceipt(hash),rpc.getTransaction(hash),rpc.getBlock(block)])
  assert(r.status===1&&r.blockNumber===block&&r.blockHash===b.hash&&r.from===issuer&&r.to===to)
  assert(t.chainId===400n&&t.value===0n&&t.blockHash===b.hash)
  const opts={signal:AbortSignal.timeout(20000)}
  const q='tx.height%3D'+block
  const res=await fetch(hub+'/cosmos/tx/v1beta1/txs?events='+q+'&query='+q+'&pagination.limit=100',opts)
  assert.equal(res.status,200)
  const found=(await res.json()).tx_responses.filter(x=>x.code===0&&Number(x.height)===block&&
    JSON.stringify(x).toLowerCase().includes(hash.toLowerCase()))
  assert.equal(found.length,1)
  assert.match(found[0].txhash,/^[A-F0-9]{64}$/)
  const explorer=hubLink(found[0].txhash)
  const logs=r.logs.filter(log=>log.address===to).map(log=>abi.parseLog(log))
  if(to)assert.equal(logs.length,1)
  return {explorer,contract:r.contractAddress,data:t.data,event:logs[0],time:b.timestamp}
}

async function verify(){
  assert.equal(source.chainId,400)
  assert.equal(source.threshold,90)
  assert.equal(source.deployments.length,2)
  assert.equal(source.steps.length,3)
  const deployments=[]
  for(const [i,build] of builds.entries()){
    const {tx,block}=source.deployments[i]
    const address=[registry,lender][i]
    const expected=await new ContractFactory(build.abi,build.bytecode).getDeployTransaction(...(i?[registry]:[]))
    const r=await receipt(tx,block,null)
    assert.equal(r.contract,address)
    assert.equal(r.data,expected.data,'Deployment differs from compiled source')
    deployments.push({name:build.name,address,block,tx,codeHash:i?source.lenderCodeHash:source.registryCodeHash,explorer:r.explorer})
  }
  const steps=[]
  let prev=deployments[1].block
  assert(prev>deployments[0].block)
  for(const [i,row] of source.steps.entries()){
    const {block,tx,observedBlock,validUntil,checkBlock,checkTx}=row
    assert(prev<block&&block<checkBlock)
    prev=checkBlock
    const action=['Publish','Update','Revoke'][i],version=Math.min(i+1,2)
    const {entry,report}=sample(subject,version,observedBlock,validUntil)
    const {digest}=entry
    const r=await receipt(tx,block,registry,reg)
    assert.equal(r.event.name,i===2?'Revoked':'Published')
    assert.equal(r.event.args.subject,subject)
    assert.equal(r.event.args.version,BigInt(version))
    assert.equal(r.event.args.digest,digest)
    if(i!==2){
      const consent=reg.decodeFunctionData('publish',r.data)[2]
      assert.equal(r.data,reg.encodeFunctionData('publish',[subject,entry,consent]))
      const domain={name:'Risk Passport Testnet',version:'1',chainId:400,verifyingContract:registry}
      assert.equal(verifyTypedData(domain,types,{subject,issuer,model,...entry},consent),subject)
      for(const k of ['coverage','observedBlock','score','validUntil'])assert.equal(r.event.args[k],BigInt(entry[k]))
    }else{
      assert.equal(digest,steps[1].digest)
      assert.equal(r.data,reg.encodeFunctionData('revoke',[subject,version]))
    }
    const c=await receipt(checkTx,checkBlock,lender,loan)
    assert.equal(c.data,loan.encodeFunctionData('check',[subject,version,digest]))
    assert.equal(c.event.name,'Checked')
    const args=c.event.args
    assert(args.subject===subject&&args.version===BigInt(version)&&args.digest===digest)
    const decision=decisions[Number(args.decision)]
    assert.equal(decision,decisions[[1,2,0][i]])
    if(i<2)assert(c.time<validUntil)
    const step={action,chainId:400,registry,lender,subject,block,version,score:i===2?null:report.points,
      grade:i===2?null:report.grade,status:i===2?'Revoked':'Active',decision,verified:i!==2,
      digest,coverage:entry.coverage,validUntil,observedBlock,tx,checkTx,checkBlock,
      explorer:r.explorer,checkExplorer:c.explorer}
    if(exporting)assert.deepEqual({...row,explorer:r.explorer,checkExplorer:c.explorer},step)
    steps.push(step)
    console.log(action,block,step.score,checkBlock,decision)
  }
  const evidence={chainId:400,issuer,subject,registry,lender,registryCodeHash:source.registryCodeHash,
    lenderCodeHash:source.lenderCodeHash,threshold:90,deployments,steps}
  if(!exporting)assert.deepEqual(source,evidence)
  const state=await current(evidence)
  assert.equal(state.status,'Revoked')
  assert.equal(state.version,2)
  assert.equal(state.digest,steps[1].digest)
  assert(!state.verified&&state.score===null&&state.decision==='Unavailable')
  console.log('Verified',used.size,'ME transactions. Current status at block',state.block,state.status)
  if(exporting)await writeFile(file,JSON.stringify(evidence,null,2)+'\n',{flag:'wx'})
}
try{await verify()}finally{rpc.destroy()}
