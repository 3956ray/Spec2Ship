
import {mkdir,readFile,writeFile,chmod} from 'node:fs/promises'
import {Wallet} from 'ethers'
import {collection} from '../../src/passport/protocol/index.mjs'
import {snapshot} from '../protocol/samples.mjs'
import {demoPair} from '../delivery/pair.mjs'
import {allow,principal} from '../../src/commerce/access.mjs'
import {publishProduct} from '../../src/commerce/orders.mjs'
import {ensure} from '../../src/commerce/proof.mjs'

export const root='tmp/rp25/'
export const local=async file=>(await readFile(root+file,'utf8')).trim()
export const config=async file=>JSON.parse(await local(file+'.json'))
export const save=(file,value)=>writeFile(root+file+'.json',JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'})
export async function merchant(){
  const pins=await config('public')
  const signer=new Wallet(await local('seller.key'))
  ensure(signer.address===pins.seller,'测试商家签名地址不匹配')
  return {signer,payTo:pins.merchant}
}
const missing=e=>{if(e.code!=='ENOENT')throw e}
export async function productPin(sku,digest){
  ensure(['rillo','guardian'].includes(sku)&&/^[0-9a-f]{64}$/.test(digest))
  const original=await config('catalog-'+sku)
  return original.htmlSha256===digest?original:config('catalog-'+sku+'-'+digest)
}
export async function setup(store){
  await mkdir(root,{mode:0o700,recursive:true})
  await chmod(root,0o700)
  await store.migrate()
  const org='demo-institution',pins={}
  for(const role of ['merchant','seller','treasury']){
    const file=role+'.key'
    if(!await local(file).catch(missing)){
      await writeFile(root+file,Wallet.createRandom().privateKey,{flag:'wx',mode:0o600})
    }
    pins[role]=new Wallet(await local(file)).address
  }
  const existing=await config('public').catch(missing)
  if(existing)ensure(Object.keys(pins).every(k=>pins[k]===existing[k]),'本地测试账户与预置地址不符')
  else await save('public',pins)
  for(const role of ['buyer','finance','reader']){
    const grant=await config(role).catch(missing)
    if(!grant)await save(role,await store.transaction(db=>allow(db,org,role,pins.treasury)))
    else await principal(store.pool,grant.token,[role])
  }
  for(const [sku,sample,title] of [['rillo','agent','Rillo 借款行为报告'],['guardian','guardian','ME Guardian 付款场景核对']]){
    const file='catalog-'+sku
    if(await config(file).catch(missing))continue
    const pair=await demoPair(collection(await snapshot(sample)))
    await store.transaction(db=>publishProduct(db,{org,sku,title,amount:'10000',...pair}))
    await save(file,pair.trust)
  }
  return {org,...pins}
}
