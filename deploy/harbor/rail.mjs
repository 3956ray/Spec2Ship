import {createHmac} from 'node:crypto'
import {Wallet,Contract,keccak256} from 'ethers'
import {hostedME,settlement} from '../../src/commerce/settlement.mjs'
import {meTestnet} from '../../src/commerce/me-testnet.mjs'
import {ensure,signEnvelope} from '../../src/commerce/proof.mjs'
import {evm} from '../../src/passport/protocol/config.mjs'
import {testnetRpc} from '../../scripts/me-payment/rpc.mjs'
import {meRail} from '../../scripts/me-payment/rail.mjs'

const abi=[
  'function DOMAIN_SEPARATOR() view returns(bytes32)',
  'function decimals() view returns(uint8)',
  'function balanceOf(address) view returns(uint256)',
  'function authorizationState(address,bytes32) view returns(bool)',
  'function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)'
]

// The hosted test relay pays gas only. Its key is scoped to this origin and
// distinct from the issuer, the operator, the treasury and the beneficiary.
export function hostedRail(store,origin,merchant,seed){
  ensure(hostedME&&seed?.length>=32&&merchant.payTo===meTestnet.payTo)
  const rpc=testnetRpc()
  const material=createHmac('sha256',seed).update('Spec2Ship/test-only/ME/EVM400/relay/v1/'+origin).digest('hex')
  const relay=new Wallet('0x'+material,rpc)
  const {asset,payer,payTo,codeHash,amount}=meTestnet
  ensure(new Set([merchant.operator,merchant.signer.address,payer,payTo,relay.address]).size===5)
  const token=new Contract(asset,abi,rpc)
  const rail=meRail({relay,abi,codeHash,payer,payee:payTo,url:evm,rememberHash:async()=>{}})
  // Serialize only gas-account nonce allocation across overlapping Render instances.
  // The checkout reservation and receipt reconciliation remain independent.
  const send=rail.facilitator.settle
  rail.facilitator.settle=async(payload,terms)=>{
    const db=await store.pool.connect()
    try{
      await db.query('SELECT pg_advisory_lock(hashtext($1))',[relay.address])
      return await send(payload,terms)
    }finally{
      // Drop the session even on a timeout: a session lock cannot leak into the pool.
      db.release(true)
    }
  }
  rail.preflight=async()=>{
    const [height,code,gas,balance,price]=await Promise.all([rail.chain.height(),rpc.getCode(asset),
      rpc.getBalance(relay.address),token.balanceOf(payer),rpc.send('eth_gasPrice',[])])
    ensure(height>0n&&keccak256(code)===codeHash&&balance>=BigInt(amount)&&BigInt(price)>0n&&
      BigInt(price)<=10000000000n&&gas>=250000n*BigInt(price),'Testnet settlement unavailable',503)
  }
  rail.describe=()=>signEnvelope('settlement',{origin,network:settlement.network,asset,codeHash,
    relay:relay.address,payTo,amount,symbol:settlement.symbol},merchant.signer)
  return rail
}
