import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {Wallet} from 'ethers'
import {connect} from '../src/commerce/db.mjs'
import {principal,allow,redeem,ticket} from '../src/commerce/access.mjs'
import {sha} from '../src/commerce/proof.mjs'
import {requestText,startSession} from '../deploy/harbor/session.mjs'
import {client} from '../scripts/commerce/buyer.mjs'

const host='https://demo.onrender.com'
test('hosted checkout cannot change the institution origin or downgrade to loopback',()=>{
  const buyer={origin:host}
  assert.throws(()=>client('http://127.0.0.1:4850',buyer))
  assert.throws(()=>client('https://other.onrender.com',buyer))
  assert.throws(()=>client(host,{}))
  assert.throws(()=>client(host+'/path',{origin:host+'/path'}))
  assert.equal(typeof client(host,buyer),'function')
})
test('HARBOR session exchange requires a fresh, single-use request for this host and operator',
  {skip:process.env.RP_COMMERCE_TEST!=='1'},async()=>{
    const schema='rp25harbor_'+randomUUID().replaceAll('-','')
    const store=connect({schema})
    const op=Wallet.createRandom()
    const login=async(origin,time,who=op)=>{
      const nonce=randomBytes(32).toString('hex')
      return 'Harbor '+time+'.'+nonce+'.'+await who.signMessage(requestText(origin,time,nonce))
    }
    const exchange=header=>store.transaction(db=>startSession(db,host,op.address,header))
    try{
      await store.migrate()
      const g=await store.transaction(async db=>{
        const grant=await allow(db,'harbor','buyer',Wallet.createRandom().address)
        await db.query("UPDATE sessions SET kind='operator',digest=$1 WHERE grant_id=$2",[sha(op.address),grant.id])
        return grant
      })
      await assert.rejects(principal(store.pool,g.token))
      await assert.rejects(principal(store.pool,op.address))
      for(const bad of [await login(host,Date.now()-61000),await login(host,Date.now()+62000),
        await login(host,Date.now(),Wallet.createRandom()),await login('https://other.onrender.com',Date.now())])
        await assert.rejects(exchange(bad),{status:401})
      const signed=await login(host,Date.now())
      const results=await Promise.allSettled([exchange(signed),exchange(signed)])
      const success=results.filter(r=>r.status==='fulfilled')
      assert.equal(success.length,1)
      assert.equal(results.find(r=>r.status==='rejected').reason.status,401)
      const key=success[0].value
      const once=await store.transaction(db=>ticket(db,key))
      const browser=await store.transaction(db=>redeem(db,once))
      await assert.rejects(store.transaction(db=>redeem(db,once)))
      assert.equal((await principal(store.pool,browser)).id,g.id)
      await store.pool.query('UPDATE grants SET revoked=true WHERE id=$1',[g.id])
      await assert.rejects(exchange(await login(host,Date.now())))
      await assert.rejects(principal(store.pool,browser))
    }finally{
      await store.pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')
      await store.close()
    }
  })
