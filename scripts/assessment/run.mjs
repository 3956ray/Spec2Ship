// Fixed, one-shot ME testnet purchase. A restart reconciles the original
// transaction hashes, never a replacement ticket or a second subscription.
import {readFile,stat,writeFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {Contract,Wallet,keccak256} from 'ethers'
import {accounts} from '../../src/passport/protocol/config.mjs'
import {origin,publisher} from '../../src/feed/model.mjs'
import {atHeight} from '../../src/feed/source.mjs'
import {authenticateEnvelope} from '../../src/commerce/proof.mjs'
import {meTestnet} from '../../src/commerce/me-testnet.mjs'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {anchor,confirmed,inspect} from '../../src/assessment/chain.mjs'
import {pack,scoreInput,verifyPrivate} from '../../src/assessment/private.mjs'
import p from '../../src/assessment/deployment.json' with {type:'json'}

const dir='tmp/assessment-run/'
const rpc=testnetRpc()
async function read(name){
  try{return JSON.parse(await readFile(dir+name+'.json','utf8'))}
  catch(e){if(e.code!=='ENOENT')throw e}
}
async function save(name,value){
  await writeFile(dir+name+'.json',JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600,flush:true})
  return value
}
async function wallet(file,address){
  assert(!((await stat(file)).mode&0o077))
  const signer=new Wallet((await readFile(file,'utf8')).trim())
  assert.equal(signer.address,address)
  return signer
}
async function get(path,auth=false,retries=3){
  const headers={}
  if(auth){
    const {buyer,pins}=JSON.parse(await readFile('tmp/harbor-operator/profile.json','utf8'))
    assert(buyer.org==='Harbor-Lab'&&buyer.origin===origin&&pins.seller===publisher)
    headers.Authorization='Bearer '+buyer.token
  }
  const r=await fetch(origin+path,{headers,redirect:'error',signal:AbortSignal.timeout(60000)})
  if(retries>0&&[409,429,503].includes(r.status)){
    await wait(6000)
    return get(path,auth,retries-1)
  }
  if(!r.ok)throw Object.assign(Error(),{code:'HTTP_'+r.status})
  return r.json()
}

async function send(name,signer,call){
  const {to,data}=call
  assert([p.asset,p.lender].includes(to))
  let hash=(await read(name))?.hash
  if(!hash){
    const from=signer.address
    const nonce=await rpc.getTransactionCount(from,'pending')
    assert.equal(nonce,await rpc.getTransactionCount(from,'latest'))
    const gasPrice=BigInt(await rpc.send('eth_gasPrice',[]))
    assert(gasPrice>0n&&gasPrice<=100000000n)
    const gasLimit=await rpc.estimateGas({from,to,data})*14n/10n
    assert(gasLimit<=1200000n)
    const raw=await signer.signTransaction({type:0,chainId:400,to,data,nonce,gasPrice,gasLimit,value:0n})
    hash=keccak256(raw)
    await save(name,{hash})
    assert.equal((await rpc.broadcastTransaction(raw)).hash,hash)
  }
  const r=await rpc.getTransactionReceipt(hash)??await rpc.waitForTransaction(hash,1,90000)
  assert(r&&r.status===1&&r.to===to&&r.from===signer.address)
  const actual=await rpc.getTransaction(hash)
  assert(actual.chainId===400n&&actual.value===0n&&actual.data===data)
  console.log(name,r.blockNumber,hash)
  return hash
}
async function receive(version){
  const saved=await read('callback-'+version)
  if(saved)return saved
  for(let n=0;n<45;n++){
    await wait(10000)
    const {request:r}=await get('/api/assessments')
    console.log('Waiting for v'+version,r?.status,r?.version,r?.checks)
    if(!r||r.status==='Pending'||r.version<version||!r.callbackTx)continue
    assert.equal(r.id,1)
    assert.equal(r.version,version)
    const ctx=await anchor(rpc,p)
    const state=await inspect(ctx,1)
    assert.equal(state.status,'Active')
    const {proof}=await get('/api/commerce/assessments?id=1',true)
    const value=verifyPrivate(proof,p,state.r,1)
    assert.equal(value.subject,accounts.agent)
    assert.equal(value.digest,r.digest)
    assert.equal(value.version,version)
    const snapshot=await atHeight(value.subject,value.height,AbortSignal.timeout(90000))
    const fact=scoreInput(snapshot,value.subject)
    for(const [k,x] of Object.entries(fact))assert.deepEqual(value[k],x)
    const outcome=Number(state.r.outcome)
    const args=[1,version,r.digest,value.height,value.cutoff,outcome]
    const {block}=await confirmed(ctx,r.callbackTx,{args})
    assert.equal(r.meets,value.score>=90)
    console.log('Private signature, source, decision verified',value.height,value.records,value.score,value.grade,r.meets)
    return save('callback-'+version,{tx:r.callbackTx,block,version,digest:r.digest,height:value.height,outcome})
  }
  throw Error('callback wait limit')
}
async function run(){
  assert.deepEqual(process.argv.slice(2),['--me-testnet'])
  if(await read('verified'))return console.log('Run already complete.')
  const ctx=await anchor(rpc,p)
  assert(ctx.active&&ctx.mandate.epoch===1n&&ctx.mandate.units===4n)
  assert(p.asset===meTestnet.asset&&p.payer===meTestnet.payer&&p.issuer===publisher)
  const {lender,oracle}=ctx
  const api=await get('/api/assessments')
  const enc=authenticateEnvelope('assessment key',api.encryption,publisher)
  assert(enc.oracle===p.oracle&&enc.chainId===400&&api.institutionActive)
  const session=await get('/api/commerce',true)
  assert(session.org==='Harbor-Lab'&&session.role==='buyer')
  const payer=await wallet('tmp/harbor-operator/me-payer.key',p.payer)
  const agent=await wallet(dir+'agent.key',p.grant.agent)
  const token=new Contract(p.asset,['function approve(address,uint256) returns (bool)',
    'function allowance(address,address) view returns(uint256)'],rpc)
  if(!await read('approve')){
    assert.equal(await oracle.count(),0n)
    assert.equal(await token.allowance(payer.address,p.oracle),0n)
  }
  const packet=await read('sealed')??await save('sealed',pack(p,1,accounts.agent,enc.publicKey))
  const approve=await send('approve',payer,await token.approve.populateTransaction(p.oracle,20000n))
  const delegate=await send('delegate',payer,await lender.delegate.populateTransaction(agent.address,2))
  const request=await send('request',agent,await lender.requestAssessment.populateTransaction(packet.ticket,packet.box))
  const a=await receive(1)
  const subscribe=await send('subscribe',agent,await lender.subscribeMonitoring.populateTransaction(1,0))
  const b=await receive(2)
  assert(b.height>a.height&&b.digest!==a.digest)
  for(let n=0;n<24;n++){
    const {request:r}=await get('/api/assessments')
    if(r?.monitoring&&r.checks>=3&&r.height>b.height){
      assert.equal(r.fee,'0.02')
      assert.equal(await token.allowance(p.payer,p.oracle),0n)
      assert.equal(await lender.remaining(),0n)
      await save('verified',{id:1,approve,delegate,request,subscribe,callbacks:[a,b],monitorUntil:r.monitorUntil,
        followUp:{height:r.height,checkedAt:r.checkedAt,checks:r.checks}})
      return console.log('Verified',r.checks,r.height,r.monitorUntil)
    }
    await wait(10000)
  }
  throw Error('Follow-up wait limit')
}
try{await run()}catch(e){
  console.error('Stopped',e.code??e.name,e.stack?.split('\n').find(s=>s.includes('scripts/assessment/run.mjs:')))
  process.exitCode=1
}finally{rpc.destroy()}
