import {hostedME} from '../../src/commerce/settlement.mjs'
import {meTestnet} from '../../src/commerce/me-testnet.mjs'
import {readFile} from 'node:fs/promises'
import {Wallet,getAddress} from 'ethers'
import {one} from '../../src/commerce/db.mjs'
import {allow} from '../../src/commerce/access.mjs'
import {publishProduct} from '../../src/commerce/orders.mjs'
import {ensure,sha} from '../../src/commerce/proof.mjs'

export async function bootstrap(store,env){
  // Preserve the original tenant binding for signed historical orders.
  const {RP_ISSUER_SEED:seed,RP_OPERATOR_ADDRESS,RP_TREASURY,RP_PAYEE}=env
  ensure(typeof seed==='string'&&seed.length>=32)
  const signer=new Wallet('0x'+sha(seed)),payTo=getAddress(RP_PAYEE),payer=getAddress(RP_TREASURY)
  ensure(new Set([payer,payTo,signer.address]).size===3)
  const org='Harbor-Lab',operator=getAddress(RP_OPERATOR_ADDRESS)
  ensure(![signer.address,payTo,payer].includes(operator))
  await store.migrate()
  await store.transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtext('harbor-provision'))")
    const prior=await one(db,'SELECT payer FROM tenants WHERE org=$1',[org])
    if(!prior){
      const g=await allow(db,org,'buyer',payer,{days:28})
      await db.query("UPDATE sessions SET kind='operator',digest=$1 WHERE grant_id=$2 AND kind='api'",[sha(operator),g.id])
    }else{
      ensure(prior.payer===payer&&await one(db,
        "SELECT 1 FROM sessions s JOIN grants g ON s.grant_id=g.id WHERE digest=$1 AND org=$2 AND s.kind='operator'",[sha(operator),org]))
    }
    for(const [sku,title] of [['rillo','Rillo Address Activity Report'],['guardian','ME Guardian Report']]){
      if(await one(db,'SELECT 1 FROM catalog WHERE org=$1 AND sku=$2',[org,sku]))continue
      const read=ext=>readFile('tmp/examples/'+sku+'.'+ext)
      await publishProduct(db,{org,sku,title,amount:'10000',
        html:await read('html'),pdf:await read('pdf'),trust:JSON.parse(await read('trust'))})
    }
  })
  return {signer,payTo:hostedME?meTestnet.payTo:payTo,operator}
}
