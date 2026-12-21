import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {ContractFactory,Wallet,Contract,getCreateAddress,keccak256} from 'ethers'
import {withLocalNode} from '../evm/local-node.mjs'
import {evm} from '../../src/passport/protocol/config.mjs'
import {testnetRpc} from './rpc.mjs'
import {testToken} from './compile.mjs'

const live=process.argv[2]==='--testnet'
const root='tmp/harbor35'
async function run(rpc){
  assert.equal(Number(await rpc.send('eth_chainId',[])),400)
  const url=rpc._getConnection().url
  assert.equal(live,url===evm)
  const dir=live?join(root,'live'):await mkdtemp(join(root,'local-'))
  await mkdir(dir,{recursive:true,mode:0o700})
  console.log(live?'Meta Earth EVM testnet':'Local Anvil settlement',dir)
  const save=(name,data,replace=false)=>writeFile(join(dir,name),Buffer.isBuffer(data)?data:JSON.stringify(data,null,2),
    {flag:replace?'w':'wx',mode:0o600,flush:true})
  async function read(name){
    try{return JSON.parse(await readFile(join(dir,name),'utf8'))}
    catch(e){if(e.code!=='ENOENT')throw e}
  }
  if(await read('evidence.json'))return console.log('Already received. No additional payment.')
  const relay=live?new Wallet((await readFile(join(root,'relay.key'),'utf8')).trim(),rpc):await rpc.getSigner(0)
  if(!live)await rpc.send('anvil_mine',['0x10'])
  let config=await read('config.json')
  if(!config){
    config={schema:'rp25me_'+randomBytes(8).toString('hex'),relay:relay.address,
      payer:Wallet.createRandom().privateKey,seller:Wallet.createRandom().privateKey,payee:Wallet.createRandom().privateKey}
    await save('config.json',config)
  }
  assert.equal(config.relay,relay.address)
  const payer=new Wallet(config.payer)
  const merchant={signer:new Wallet(config.seller),payTo:new Wallet(config.payee).address}
  const {abi,bytecode}=testToken()
  let deployment=await read('deployment.json')
  if(!deployment){
    const factory=new ContractFactory(abi,bytecode,relay)
    const tx=await factory.getDeployTransaction(payer.address)
    const gasPrice=BigInt(await rpc.send('eth_gasPrice',[]))
    assert(gasPrice>0n&&gasPrice<=10000000000n)
    const gasLimit=await relay.estimateGas(tx)*13n/10n
    assert(gasLimit<=1800000n)
    const balance=await rpc.getBalance(relay.address)
    console.log('Gas estimate with margin',String(gasLimit),'price',String(gasPrice),'balance',String(balance))
    assert(balance>=(gasLimit+250000n)*gasPrice,'Waiting for test MEC')
    const nonce=await rpc.getTransactionCount(relay.address,'pending')
    assert.equal(nonce,0)
    const asset=getCreateAddress({from:relay.address,nonce})
    assert.equal(await rpc.getCode(asset),'0x')
    await save('deploying.json',{asset,nonce,creation:keccak256(tx.data)})
    const submitted=await relay.sendTransaction({...tx,gasPrice,gasLimit,nonce,type:0})
    deployment={asset,hash:submitted.hash}
    await save('deployment.json',deployment)
    console.log('RPTEST deployment',deployment.hash)
  }
  const {asset,hash}=deployment
  const receipt=await rpc.waitForTransaction(hash,1,90000)
  assert.equal(receipt.status,1)
  assert.equal(receipt.from,relay.address)
  assert.equal(receipt.contractAddress,asset)
  const code=await rpc.getCode(asset)
  assert.notEqual(code,'0x')
  const codeHash=keccak256(code)
  const token=new Contract(asset,abi,rpc)
  assert.equal(await token.totalSupply(),1000000n)
  assert.equal(await token.symbol(),'RPTEST')
  if(!await read('authorized.json')){
    assert.equal(await token.balanceOf(payer.address),1000000n)
    assert.equal(await token.balanceOf(merchant.payTo),0n)
  }
  process.env.RP_SCHEMA=config.schema
  process.env.RP_ME_TEST_TOKEN=asset
  const {runCheckout}=await import('./checkout.mjs')
  const ctx={dir,save,read,payer,merchant,relay,url,abi,codeHash,live}
  if(!live){
    // Reopen the API on a new port between signing and first submission.
    await assert.rejects(runCheckout({...ctx,beforeSubmit(){throw Error('Local disconnect')}}),/Local disconnect/)
  }
  const result=await runCheckout(ctx)
  if(!live){
    const recovered=await runCheckout(ctx)
    assert.deepEqual(recovered.proof,result.proof)
    assert.equal(recovered.order,result.order)
  }
  assert.equal(await token.balanceOf(payer.address),990000n)
  assert.equal(await token.balanceOf(merchant.payTo),10000n)
  assert.equal(await token.authorizationState(payer.address,result.proof.nonce),true)
  await save('evidence.json',{live,network:'eip155:400',token:'RPTEST',quantity:'0.01',deployment,
    codeHash,issuer:merchant.signer.address,...result,completed:new Date().toISOString()})
  console.log('Receipt, balances, signatures and repeat pickup verified.')
}

async function main(){
  assert(process.argv.length===(live?3:2))
  assert(!process.env.RP_DATABASE_URL&&!process.env.RENDER_EXTERNAL_URL&&!process.env.RP_ME_TEST_TOKEN)
  await mkdir(root,{recursive:true,mode:0o700})
  if(!live)return withLocalNode(run,400)
  const rpc=testnetRpc()
  try{await run(rpc)}finally{rpc.destroy()}
}
main().catch(e=>{
  // Never log encoded authorizations, signed transactions, grants or keys.
  console.error(e.code||e.name,e.status||'',e.stack?.split('\n').filter(x=>x.trim().startsWith('at ')).slice(0,4))
  if(e.message==='Waiting for test MEC'||/^HTTP \d+ /.test(e.message))console.error(e.message)
  process.exitCode=1
})
