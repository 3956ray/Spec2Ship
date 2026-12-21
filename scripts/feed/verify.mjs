// Public, read-only verification. No service login, signing or broadcast.
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {ContractFactory} from 'ethers'
import {testnetRpc} from '../me-payment/rpc.mjs'
import {accounts,hub,hubLink} from '../../src/passport/protocol/config.mjs'
import {series,statement} from '../../src/feed/model.mjs'
import {anchor,inspect} from '../../src/feed/chain.mjs'
import {atHeight,scanStream} from '../../src/feed/source.mjs'
import pins from '../../src/feed/deployment.json' with {type:'json'}
import {checkAck,checkAlert} from './check.mjs'
import {compile} from './compile.mjs'

const rpc=testnetRpc()
const signal=AbortSignal.timeout(240000)
async function link(hash,block){
  const q='tx.height%3D'+block
  const res=await fetch(hub+'/cosmos/tx/v1beta1/txs?events='+q+'&query='+q+'&pagination.limit=100',{signal,redirect:'error'})
  assert(res.ok)
  const found=(await res.json()).tx_responses.filter(x=>x.code===0&&+x.height===block&&
    JSON.stringify(x).toLowerCase().includes(hash.toLowerCase()))
  assert.equal(found.length,1)
  assert.match(found[0].txhash,/^[A-F0-9]{64}$/)
  return hubLink(found[0].txhash)
}
try{
  for(const [i,b] of compile().entries()){
    const d=pins.deployments[i],tx=await rpc.getTransaction(d.tx),r=await rpc.getTransactionReceipt(d.tx)
    assert.equal(r.contractAddress,i?pins.lender:pins.registry)
    assert.equal(r.blockNumber,d.block)
    assert.equal(r.status,1)
    assert.equal(tx.chainId,400n)
    const factory=new ContractFactory(b.abi,b.bytecode)
    assert.equal((await factory.getDeployTransaction(i?pins.registry:pins.issuer)).data,tx.data)
    console.log(b.name,r.contractAddress,await link(d.tx,d.block))
  }
  let previous
  for(const version of [1,2]){
    const {proof,ack,receivedAt}=JSON.parse(await readFile('submission/feed/'+version+'.json','utf8'))
    const {v}=await checkAlert(rpc,proof)
    assert.equal(v.version,version)
    assert.equal(v.previous,previous?.digest??null)
    checkAck(ack,v)
    assert(Number.isFinite(Date.parse(receivedAt)))
    const input=await atHeight(accounts.agent,v.observedBlock,signal)
    const entry=statement(input,series,1,version)
    assert.equal(entry.digest,v.digest)
    assert.equal(entry.tenths/10,v.score)
    if(previous){
      const snapshot=JSON.parse(Buffer.from(input.evidence,'base64')).discovery.snapshot
      const {added}=await scanStream(previous,signal,async()=>({...snapshot,input,behind:false}))
      assert(added>0&&added===v.change.added&&previous.score!==v.score&&v.verified)
      assert.deepEqual(v.change,{added,from:previous.score,to:v.score,scoreChanged:true})
    }else assert(!v.verified&&v.status==='Historical')
    previous={input,digest:v.digest,score:v.score}
    console.log('Verified',version,v.observedBlock,v.score,v.grade,v.decision,ack.value.acknowledgedAt,await link(v.tx,v.block))
  }
  const latest=await inspect(await anchor(rpc,pins))
  assert(latest.view.version>=2)
  console.log('Current separate read',latest.view)
}finally{rpc.destroy()}
