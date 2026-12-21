import {AbiCoder,ContractFactory,Wallet,getCreateAddress,Signature} from 'ethers'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {testnetRpc} from './rpc.mjs'
import {testToken} from './compile.mjs'

const rpc=testnetRpc()
async function simulate(){
  const {abi,bytecode}=testToken(true)
  assert.equal(Number(await rpc.send('eth_chainId',[])),400)
  const from=Wallet.createRandom().address
  const parent=getCreateAddress({from,nonce:0})
  const asset=getCreateAddress({from:parent,nonce:1})
  process.env.RP_SCHEMA='rp25me_'+randomBytes(8).toString('hex')
  process.env.RP_ME_TEST_TOKEN=asset
  const {approvePayment}=await import('../commerce/buyer.mjs')
  const {challenge,checkAuthorization}=await import('../../src/commerce/x402.mjs')
  const origin='http://127.0.0.1:4080'
  const payer=Wallet.createRandom()
  const q={id:randomUUID(),rail:'x402',network:'eip155:400',asset,payer:payer.address,
    payTo:Wallet.createRandom().address,amount:'10000',expiresAt:new Date(Date.now()+300000).toISOString()}
  const required=challenge(origin,q)
  const signed=await approvePayment({value:q},required,origin,payer.privateKey)
  const {payload}=checkAuthorization(signed['PAYMENT-SIGNATURE'],signed['RP-Order-Signature'],required,{value:q})
  const {v,r,s}=Signature.from(payload.signature)
  const tx=await new ContractFactory(abi,bytecode).getDeployTransaction(
    q.payer,q.payTo,payload.authorization.validBefore,payload.authorization.nonce,v,r,s)
  const result=await rpc.send('eth_call',[{from,data:tx.data,gas:'0x4c4b40'},'latest'])
  const [actual,received,used]=AbiCoder.defaultAbiCoder().decode(['address','uint256','bool'],result)
  assert.equal(actual,asset)
  assert.equal(received,10000n)
  assert.equal(used,true)
  assert.equal(await rpc.getCode(asset),'0x')
  console.log('ME testnet eth_call only. x402 exact, 10000 micro-RPTEST, nonce consumed in simulation. No broadcast.')
}
simulate().catch(e=>{
  console.error(e.code||e.name,e.info?.error?.code,e.response?.statusCode,e.response?.statusMessage,e.shortMessage?.slice(0,90),e.stack?.split('\n').filter(x=>x.trim().startsWith('at ')).slice(0,2))
  process.exitCode=1
}).finally(()=>rpc.destroy())
