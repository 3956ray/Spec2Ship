// One-shot testnet run. Durable signed transaction hashes precede broadcast.
// A restart only reconciles known hashes. Never regenerate an uncertain send.
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises'
import {ContractFactory,Contract,Wallet,keccak256,getCreateAddress} from 'ethers'
import assert from 'node:assert/strict'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {compile} from './compile.mjs'
import {authenticateEnvelope} from '../../src/commerce/proof.mjs'
import {publisher,origin,series} from '../../src/feed/model.mjs'
import {meTestnet} from '../../src/commerce/me-testnet.mjs'

const dir='tmp/feed-run/'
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
    run={issuer,firstNonce}
    await save('run',run)
  }
  assert.equal(run.issuer,issuer)
  const response=await fetch(origin+'/api/settlement',{redirect:'error',signal:AbortSignal.timeout(60000)})
  const rail=authenticateEnvelope('settlement',await response.json(),publisher)
  assert(rail.origin===origin&&rail.network==='eip155:400'&&rail.asset===meTestnet.asset)
  assert.equal(await rpc.getCode(publisher),'0x')
  const [registryBuild,lendingBuild]=compile()
  let next=run.firstNonce
  async function send(label,tx){
    const nonce=next++
    const saved=await read(label)
    const to=tx.to??null,value=tx.value??0n
    let hash=saved?.hash
    if(!saved){
      assert.equal(await rpc.getTransactionCount(issuer,'pending'),nonce)
      const gasPrice=BigInt(await rpc.send('eth_gasPrice',[]))
      assert(gasPrice>0n&&gasPrice<=100000000n)
      const gasLimit=(await rpc.estimateGas({from:issuer,to,value,data:tx.data}))*14n/10n
      assert(gasLimit<=(to?400000n:2200000n))
      const raw=await wallet.signTransaction({type:0,chainId:400,nonce,to,data:tx.data,gasPrice,gasLimit,value})
      hash=keccak256(raw)
      await save(label,{hash,nonce})
      const sent=await rpc.broadcastTransaction(raw)
      assert.equal(sent.hash,hash)
    }
    const r=await rpc.getTransactionReceipt(hash)??await rpc.waitForTransaction(hash,1,90000)
    assert(r&&r.status===1&&r.from===issuer&&r.to===to)
    const actual=await rpc.getTransaction(hash)
    assert(actual.nonce===nonce&&actual.value===value&&actual.data===tx.data&&actual.chainId===400n)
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
  const reg=await deploy(registryBuild,[publisher])
  const consumer=await deploy(lendingBuild,[reg.address])
  const registry=new Contract(reg.address,registryBuild.abi,rpc)
  assert.equal(await registry.issuer(),publisher)
  assert.equal(await registry.REPORT(),series)
  // One fixed test-gas allocation. No public caller can select the destination.
  const gas=await send('publisher-gas',{to:publisher,data:'0x',value:1000000000000000n})
  const pins={chainId:400,issuer:publisher,series,registry:reg.address,lender:consumer.address,
    threshold:90,deployments:[reg,consumer],gas:gas.hash}
  await save('complete',pins)
}
const rpc=testnetRpc()
try{await launch(rpc)}catch(e){
  console.error('Deployment halted',e.code??e.name,e.shortMessage?.slice(0,90))
  process.exitCode=1
}finally{rpc.destroy()}
