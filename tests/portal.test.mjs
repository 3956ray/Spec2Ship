import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {selection,matchScope,searches} from '../src/commerce/search.mjs'
import {accounts,payments} from '../src/passport/protocol/config.mjs'
import {collection} from '../src/passport/protocol/index.mjs'
import {snapshot} from '../scripts/protocol/samples.mjs'
import {checkScope} from '../src/commerce/proof.mjs'
import {randomUUID} from 'node:crypto'

test('P32 local English pages expose scoped samples, session help and explicit checkout',async()=>{
  const files=await Promise.all(['home.html','institution.html','assets/institution.js','assets/portal.css']
    .map(file=>readFile(new URL('../web/'+file,import.meta.url),'utf8')))
  const [home,portal,script]=files
  for(const page of [home,portal]){
    assert.match(page,/<html lang="en">/)
    assert.doesNotMatch(page,/\p{Script=Han}|\son\w+=|<style|(?:src|href)="https?:/iu)
    assert.match(page,/\/examples\/rillo\.html/)
    assert.match(page,/\/examples\/guardian\.html/)
  }
  assert.match(home,/\/institution\.html/)
  assert.match(home,/>B<[^]*88\.2%/)
  assert.match(portal,/open buyer en/)
  assert.doesNotMatch(script,/\.innerHTML|\.outerHTML|localStorage|sessionStorage|window\.ethereum/)
  for(const id of script.matchAll(/\$\('([\w-]+)'\)/g))assert.ok(portal.includes('id="'+id[1]+'"'),id[1])
})

test('P33 only a checksummed address or a bounded, unambiguous selection from one adapter',async()=>{
  const first=payments[0]
  assert.deepEqual(selection({sku:'guardian',hashes:[payments[1],first]}).hashes,[first,payments[1]].sort())
  assert.equal(selection({sku:'rillo',address:accounts.agent}).address,accounts.agent)
  for(const body of [{sku:'rillo',sample:'guardian'},{sku:'rillo',address:accounts.agent+'x'},
    {sku:'rillo',sample:'agent',amount:'1'},{sku:'rillo',address:accounts.agent,score:100},
    {sku:'guardian',hashes:[]},{sku:'guardian',hashes:[first,'0x'+first.slice(2).toUpperCase()]},
    {sku:'guardian',hashes:Array(21).fill(first)},{sku:'guardian',address:accounts.agent},
    {sku:'guardian',hashes:['invalid']},{sku:'rillo',sample:'__proto__'}])assert.throws(()=>selection(body))
  const c=collection(await snapshot('agent')),input={sku:'rillo',sample:'agent'}
  assert.throws(()=>matchScope({...input,sample:'keeper'},c))
  assert.throws(()=>matchScope(input,{...c,protocol:{...c.protocol,partial:true}}))
  assert.throws(()=>matchScope(input,{...c,protocol:{...c.protocol,rows:[{contract:null}]}}))
  const bad=searches({read:async()=>{throw Error('offline')}})
  await assert.rejects(bad(async()=>({id:randomUUID()}),input),{status:422})
})

test('P33 a signed quote cannot describe another cutoff or set of requests',async()=>{
  const c=collection(await snapshot('guardian'))
  const subject=c.protocol.subject,sku='guardian',amount='10000'
  const search={searchId:randomUUID(),sku,source:'sample',amount,subject,hashes:[...payments].sort(),
    asOf:c.protocol.cutoff,height:c.protocol.throughHeight,records:3}
  const check=override=>checkScope({sku,amount,trust:{subject},search:{...search,...override}},
    {...c,subject:{value:subject},throughHeight:c.protocol.throughHeight})
  check({})
  for(const change of [{height:1},{records:2},{hashes:[payments[0]]},{subject:accounts.keeper},
    {sku:'rillo'},{amount:'9999'},{asOf:'unknown'}])assert.throws(()=>check(change))
})
