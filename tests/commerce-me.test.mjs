import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {Wallet,ContractFactory,keccak256} from 'ethers'
import {withLocalNode} from '../scripts/evm/local-node.mjs'
import {testToken} from '../scripts/me-payment/compile.mjs'

test('ME payment profile cannot run under a hosted or shared schema',async()=>{
  const original={...process.env}
  try{
    delete process.env.RP_ME_TEST_TOKEN
    assert.equal((await import('../src/commerce/settlement.mjs?default')).settlement.chainId,84532)
    process.env.RP_ME_TEST_TOKEN=Wallet.createRandom().address
    process.env.RP_SCHEMA='rp25'
    await assert.rejects(import('../src/commerce/settlement.mjs?shared'),/isolated/)
    process.env.RP_SCHEMA='rp25me_123456789abcdef0'
    process.env.RENDER_EXTERNAL_URL='https://example.invalid'
    await assert.rejects(import('../src/commerce/settlement.mjs?hosted'),/isolated/)
  }finally{process.env=original}
})

test('EVM 400 x402 exact payment binds the report, reconciles one receipt and rejects reuse',
  {skip:process.env.RP_ME_ANVIL!=='1'},async()=>{
    const {abi,bytecode}=testToken()
    await withLocalNode(async rpc=>{
      await rpc.send('anvil_mine',['0x10'])
      const relay=await rpc.getSigner(0)
      const payer=Wallet.createRandom(),payee=Wallet.createRandom().address
      const token=await new ContractFactory(abi,bytecode,relay).deploy(payer.address)
      await token.waitForDeployment()
      const asset=await token.getAddress(),network='eip155:400'
      const codeHash=keccak256(await rpc.getCode(asset))
      process.env.RP_ME_TEST_TOKEN=asset
      process.env.RP_SCHEMA='rp25me_123456789abcdef0'
      const {meRail}=await import('../scripts/me-payment/rail.mjs')
      const {challenge,checkAuthorization}=await import('../src/commerce/x402.mjs')
      const {approvePayment}=await import('../scripts/commerce/buyer.mjs')
      const {connect}=await import('../src/commerce/db.mjs')
      assert.throws(()=>connect({url:'postgres://example.invalid'}),/schema mismatch/)
      const recorded=[]
      const {chain,facilitator}=meRail({relay,abi,codeHash,payer:payer.address,payee,
        url:rpc._getConnection().url,rememberHash:h=>recorded.push(h)})
      const q={id:randomUUID(),rail:'x402',asset,network,payer:payer.address,payTo:payee,
        amount:'10000',expiresAt:new Date(Date.now()+300000).toISOString()}
      const origin='http://127.0.0.1:4080'
      const required=challenge(origin,q),terms=required.accepts[0]
      const signed=await approvePayment({value:q},required,origin,payer.privateKey)
      const check=value=>checkAuthorization(signed['PAYMENT-SIGNATURE'],signed['RP-Order-Signature'],required,{value})
      assert.throws(()=>check({...q,id:randomUUID()}))
      const p=check(q)
      for(const patch of [{amount:'20000'},{network:'eip155:84532'},{asset:payee},{payTo:payer.address}])
        await assert.rejects(facilitator.verify(p,{...terms,...patch}))
      assert.equal((await facilitator.verify(p,terms)).isValid,true)
      const result=await facilitator.settle(p,terms)
      const attempt={hash:result.transaction,nonce:p.payload.authorization.nonce}
      assert.deepEqual(recorded,[attempt.hash])
      assert.deepEqual(await chain.inspect(q,attempt),{})
      await rpc.send('anvil_mine',['0x3'])
      const {proof}=await chain.inspect(q,attempt)
      assert.equal(proof.amount,'10000')
      assert.equal(proof.network,network)
      assert.equal(await token.balanceOf(payee),10000n)
      await assert.rejects(chain.inspect({...q,asset:payee},attempt))
      await assert.rejects(facilitator.settle(p,terms))
      assert.equal(recorded.length,1)
    },400)
  })
