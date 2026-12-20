import {Contract,Signature,getAddress,keccak256,TypedDataEncoder} from 'ethers'
import {createPublicClient,http} from 'viem'
import {settlement} from '../../src/commerce/settlement.mjs'
import {ensure} from '../../src/commerce/proof.mjs'
import {receiptReader} from '../../src/commerce/base.mjs'
import {evm} from '../../src/passport/protocol/config.mjs'

export function independentReader(url){
  ensure(url===evm||/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
  return receiptReader(createPublicClient({transport:http(url,{timeout:14000,retryCount:1}),cacheTime:0}))
}

// Only the test relay holds gas. The facilitator never receives the payer key.
// A signed authorization is single-use, and server-side reservations survive a timeout.
export function meRail({relay,abi,codeHash,payer,payee,url,rememberHash}){
  const {chainId,network,asset,name,version}=settlement
  ensure(chainId===400&&new Set([relay.address,payer,payee]).size===3)
  const token=new Contract(asset,abi,relay)
  const rpc=relay.provider
  const chain=independentReader(url)
  async function validate(p,terms){
    const a=p.payload.authorization
    ensure(p.x402Version===2&&terms.network===network&&terms.asset===asset&&terms.scheme==='exact'&&
      terms.amount==='10000'&&terms.payTo===payee&&a.from===payer&&a.to===payee&&a.value===terms.amount)
    ensure(Number(await rpc.send('eth_chainId',[]))===chainId&&rpc._getConnection().url===url)
    ensure(keccak256(await rpc.getCode(asset))===codeHash&&
      await token.DOMAIN_SEPARATOR()===TypedDataEncoder.hashDomain({chainId,verifyingContract:asset,name,version}))
    ensure(await token.decimals()===6n&&!(await token.authorizationState(payer,a.nonce)))
    const {v,r,s}=Signature.from(p.payload.signature)
    const args=[payer,payee,a.value,a.validAfter,a.validBefore,a.nonce,v,r,s]
    await token.transferWithAuthorization.staticCall(...args)
    return args
  }
  const facilitator={
    async verify(p,terms){
      await validate(p,terms)
      return {isValid:true,payer:getAddress(payer)}
    },
    async settle(p,terms){
      const args=await validate(p,terms)
      const gasPrice=BigInt(await rpc.send('eth_gasPrice',[]))
      ensure(gasPrice>0n&&gasPrice<=10000000000n,'Gas outside the test budget')
      const gasLimit=(await token.transferWithAuthorization.estimateGas(...args))*13n/10n
      ensure(gasLimit<=250000n,'Unexpected token gas estimate')
      const tx=await token.transferWithAuthorization(...args,{type:0,gasPrice,gasLimit})
      await rememberHash(tx.hash)
      return {success:true,payer,network,transaction:tx.hash}
    }
  }
  return {chain,facilitator}
}
