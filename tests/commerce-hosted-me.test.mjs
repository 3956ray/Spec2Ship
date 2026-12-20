import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {decodePaymentResponseHeader} from '@x402/core/http'
import {meTestnet} from '../src/commerce/me-testnet.mjs'
import {migrateCheckout} from '../src/commerce/db.mjs'
import {statement} from '../src/commerce/ledger.mjs'
import {paymentStatus} from '../src/commerce/x402.mjs'
import {signOnce} from '../deploy/harbor/buyer.mjs'
import {tmpdir} from 'node:os'
import {mkdtemp,rm} from 'node:fs/promises'
import {lab} from './lifecycle-fixture.mjs'

const me={network:'eip155:400',asset:meTestnet.asset}
test('P36 Render uses a fixed ME test asset and a separate gas-only relay',()=>{
  const output=execFileSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    import {Wallet} from 'ethers'
    import {hostedRail} from './deploy/harbor/rail.mjs'
    import {settlement} from './src/commerce/settlement.mjs'
    import {connect} from './src/commerce/db.mjs'
    import {quote} from './src/commerce/orders.mjs'
    import {meTestnet} from './src/commerce/me-testnet.mjs'
    import {authenticateEnvelope} from './src/commerce/proof.mjs'
    assert.throws(()=>connect(),/private Render/)
    const merchant={signer:Wallet.createRandom(),operator:Wallet.createRandom().address,payTo:meTestnet.payTo}
    const describe=async origin=>authenticateEnvelope('settlement',
      await hostedRail(null,origin,merchant,'t'.repeat(64)).describe(),merchant.signer.address)
    const desc=await describe('https://example.onrender.com')
    assert.equal(desc.relay,(await describe(desc.origin)).relay)
    assert.notEqual(desc.relay,(await describe('https://other.onrender.com')).relay)
    assert.equal(desc.asset,meTestnet.asset)
    assert.equal(settlement.chainId,400)
    await assert.rejects(quote(null,null,{rail:'direct'}),/Only x402/)
    process.env.RP_ME_TEST_TOKEN=meTestnet.asset
    await assert.rejects(import('./src/commerce/settlement.mjs?invalid'),/isolated/)
    console.log(desc.network)
  `],{encoding:'utf8',env:{RP_HARBOR_PROFILE:'me-testnet-v1'}})
  assert.equal(output.trim(),me.network)
})

test('P36 switching currency preserves signed historical quotes, receipts and pickup, and blocks pending legacy debt',
  {skip:process.env.RP_COMMERCE_TEST!=='1'},async t=>{
    const f=await lab(t)
    const migrate=()=>f.a.transaction(db=>migrateCheckout(db,me))
    await assert.rejects(migrate,/legacy settlement/)
    const paid=await f.offer('x402'),open=await f.offer('x402')
    const {id,network,payer}=paid.value
    await f.accept(id)
    const tx='0x'+'a'.repeat(64)
    await f.a.transaction(async db=>{
      await db.query("UPDATE orders SET payment='paid',tx=$1 WHERE id IN ($2,$3)",[tx,id,f.id])
      await db.query('INSERT INTO attempts(order_id,nonce,start_block,valid_before,proofs,done) VALUES($1,$2,1,1,$3,true)',
        [id,'archived',{network,from:payer}])
      await db.query(`INSERT INTO movements VALUES('me',$1,10000,$2,now())`,[f.org,me])
      await db.query(`INSERT INTO ledger(org,kind,amount,reference) VALUES($1,'suspense',10000,'me')`,[f.org])
    })
    await migrate()
    await migrate()
    await assert.rejects(f.offer('x402'),/Retired settlement profile/)
    await assert.rejects(f.a.pool.query("UPDATE orders SET state='accepted' WHERE id=$1",[open.value.id]),/Retired settlement profile/)
    const data=await paymentStatus(f.a,f.buyer.token,id)
    assert.equal(decodePaymentResponseHeader(data.headers['PAYMENT-RESPONSE']).network,network)
    assert.equal(data.body.order.network,network)
    assert.deepEqual((await f.post('/orders/'+id+'/pickup')).data.manifest.quote,paid)
    await assert.rejects(f.accept(open.value.id))
    const stmt=await statement(f.a.pool,f.org,new Date().toISOString().slice(0,7))
    assert.equal(stmt.totals.suspense,undefined)
    assert.equal(stmt.totals.invoice,'10000')
  })

test('P36 interrupted signer can retry, concurrent senders release one authorization',async t=>{
  const dir=await mkdtemp(tmpdir()+'/checkout-test-')+'/'
  t.after(()=>rm(dir,{force:true,recursive:true}))
  await assert.rejects(signOnce(dir,async()=>{throw Error('interrupted')}),/interrupted/)
  const run=()=>signOnce(dir,async()=>({approved:true}))
  const results=await Promise.allSettled([run(),run()])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'EEXIST')
})
