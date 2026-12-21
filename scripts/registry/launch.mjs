// One-shot testnet run. Durable signed transaction hashes precede broadcast.
// A restart only reconciles known hashes. Never regenerate an uncertain send.
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises'
import {ContractFactory,Contract,Wallet,keccak256,getCreateAddress} from 'ethers'
import assert from 'node:assert/strict'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {compile} from './compile.mjs'
import {sample,approve} from './sample.mjs'
import {readState,decisions} from './read.mjs'

const dir='tmp/registry-run/'
const read=async name=>{
  try{return JSON.parse(await readFile(dir+name+'.json','utf8'))}
  catch(e){if(e.code!=='ENOENT')throw e}
}
const save=(name,data)=>writeFile(dir+name+'.json',JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx',flush:true})

async function launch(rpc){
  assert.deepEqual(process.argv.slice(2),['--me-testnet'])
  assert.equal((await rpc.getNetwork()).chainId,400n)
  if(await read('complete'))return console.log('Already recorded. Run the read-only verifier.')
  await mkdir(dir,{recursive:true,mode:0o700})
  const location=process.env.RP_DEMO_DEPLOYER_FILE
  assert(location&&!( (await stat(location)).mode & 0o077),'Need owner-only test deployer file')
  const wallet=new Wallet((await readFile(location,'utf8')).trim(),rpc)
  const issuer=wallet.address
  assert.equal(issuer,process.env.RP_DEMO_DEPLOYER,'Confirm the public test deployer')
  let run=await read('run')
  if(!run){
    const firstNonce=await rpc.getTransactionCount(issuer,'pending')
    assert.equal(await rpc.getTransactionCount(issuer,'latest'),firstNonce)
    const gasPrice=BigInt(await rpc.send('eth_gasPrice',[]))
    assert(gasPrice>0n&&gasPrice<=100000000n)
    assert(await rpc.getBalance(issuer)>gasPrice*5000000n,'Need test MEC')
    run={issuer,firstNonce,subjectKey:Wallet.createRandom().privateKey}
    await save('run',run)
  }
  assert.equal(run.issuer,issuer)
  const signer=new Wallet(run.subjectKey)
  const subject=signer.address
  const [registryBuild,lendingBuild]=compile()
  let next=run.firstNonce
  async function send(label,tx){
    const nonce=next++
    const saved=await read(label)
    const to=tx.to??null
    let hash=saved?.hash
    if(!saved){
      assert.equal(await rpc.getTransactionCount(issuer,'pending'),nonce)
      const gasPrice=BigInt(await rpc.send('eth_gasPrice',[]))
      assert(gasPrice>0n&&gasPrice<=100000000n)
      const gasLimit=(await rpc.estimateGas({from:issuer,to,data:tx.data}))*14n/10n
      assert(gasLimit<=(to?400000n:2200000n))
      const raw=await wallet.signTransaction({type:0,chainId:400,nonce,to,data:tx.data,gasPrice,gasLimit,value:0n})
      hash=keccak256(raw)
      await save(label,{hash,nonce})
      const sent=await rpc.broadcastTransaction(raw)
      assert.equal(sent.hash,hash)
    }
    const r=await rpc.getTransactionReceipt(hash)??await rpc.waitForTransaction(hash,1,90000)
    assert(r&&r.status===1&&r.from===issuer&&r.to===to)
    const actual=await rpc.getTransaction(hash)
    assert(actual.nonce===nonce&&actual.value===0n&&actual.data===tx.data&&actual.chainId===400n)
    console.log(label,r.blockNumber,hash)
    return r
  }
  async function deploy(build,args=[]){
    const expected=getCreateAddress({from:issuer,nonce:next})
    const factory=new ContractFactory(build.abi,build.bytecode)
    const r=await send(build.name,await factory.getDeployTransaction(...args))
    assert.equal(r.contractAddress,expected)
    const code=await rpc.getCode(expected)
    assert.notEqual(code,'0x')
    return {name:build.name,address:expected,block:r.blockNumber,tx:r.hash,codeHash:keccak256(code)}
  }
  const reg=await deploy(registryBuild), consumer=await deploy(lendingBuild,[reg.address])
  const pins={chainId:400,issuer,subject,registry:reg.address,lender:consumer.address,
    registryCodeHash:reg.codeHash,lenderCodeHash:consumer.codeHash,threshold:90,
    deployments:[reg,consumer],steps:[]}
  const registry=new Contract(reg.address,registryBuild.abi,rpc)
  const lender=new Contract(consumer.address,lendingBuild.abi,rpc)
  for(const [i,action] of ['Publish','Update','Revoke'].entries()){
    const done=await read(action+'-result')
    if(done){pins.steps.push(done);next+=2;continue}
    const version=Math.min(i+1,2)
    const label='input-'+version
    let args=await read(label)
    if(!args){
      const head=await rpc.getBlock('latest')
      args={height:head.number,until:head.timestamp+86400}
      await save(label,args)
    }
    const {entry}=sample(subject,version,args.height,args.until)
    const tx=i===2?await registry.revoke.populateTransaction(subject,version):
      await registry.publish.populateTransaction(subject,entry,await approve(signer,reg.address,issuer,entry))
    const r=await send(action,tx)
    const state=await readState(rpc,pins,r.blockNumber)
    assert.equal(state.verified,i<2)
    assert.equal(state.version,version)
    assert.equal(state.digest,entry.digest)
    assert.equal(state.score,[88.2,94.1,null][i])
    assert.equal(state.decision,decisions[[1,2,0][i]])
    assert.equal(await registry.verify(subject,version,keccak256('0x1234')),false)
    if(i>0)assert.equal(await registry.verify(subject,1,pins.steps[0].digest),false)
    const check=await send(action+'-check',await lender.check.populateTransaction(subject,version,entry.digest))
    const event=check.logs.filter(log=>log.address===consumer.address).map(log=>lender.interface.parseLog(log))
    assert.equal(event.length,1)
    const {subject:who,version:v,digest,decision}=event[0].args
    assert(who===subject&&v===BigInt(version)&&digest===entry.digest&&decisions[Number(decision)]===state.decision)
    const row={action,...state,tx:r.hash,checkTx:check.hash,checkBlock:check.blockNumber}
    await save(action+'-result',row)
    pins.steps.push(row)
    console.log(action,state.status,state.score,state.decision)
  }
  await save('complete',pins)
}
const rpc=testnetRpc()
try{await launch(rpc)}catch(e){console.error(e.code??e.name,e.shortMessage??e.message?.slice(0,110),e.stack?.split('\n').find(s=>s.includes('launch.mjs')));process.exitCode=1}finally{rpc.destroy()}
