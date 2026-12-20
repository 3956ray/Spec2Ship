// Exercise the English client in a throwaway institution. No payment broadcast.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {lab,sample} from '../../tests/lifecycle-fixture.mjs'
import {ticket} from '../../src/commerce/access.mjs'
import {publishProduct} from '../../src/commerce/orders.mjs'
import {payments} from '../../src/passport/protocol/config.mjs'
import {verifyDelivery} from '../../src/commerce/proof.mjs'

const live=process.argv.includes('--live')
await mkdir('tmp/portal',{recursive:true})
const dir=await mkdtemp('tmp/portal/review-')
console.log(dir)
const errors=[]
let cleanup,browser
try{
  const f=await lab({after:cb=>{cleanup=cb}})
  const pair=await sample({guardian:true})
  await f.a.transaction(db=>publishProduct(db,{org:f.org,sku:'guardian',title:'ME Guardian Report',amount:'10000',...pair}))
  browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||
    (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'/usr/bin/chromium'),
    env:Object.fromEntries(['PATH','HOME','TMPDIR','LANG'].map(k=>[k,process.env[k]||'']))})
  const page=await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.request().url().startsWith(f.origin+'/')?r.continue():r.abort())
  const screen=async tag=>{
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:width===390?844:960})
      await page.evaluate(()=>window.scrollTo(0,0))
      const height=await page.evaluate(()=>document.documentElement.scrollHeight)
      await page.setViewportSize({width,height})
      await page.screenshot({path:dir+'/'+tag+'-'+width+'.png'})
      const actual=await page.evaluate(()=>document.documentElement.scrollWidth)
      assert.equal(actual,width,tag+' layout')
      assert.doesNotMatch(await page.locator('body').innerText(),/\p{Script=Han}/u)
    }
  }
  const login=async role=>{
    const code=await f.a.transaction(db=>ticket(db,f[role].token))
    await page.goto(f.origin+'/api/commerce/login?lang=en&ticket='+code).catch(()=>{throw Error('Login failed')})
    await page.locator('#app-body').waitFor()
    assert.equal(await page.locator('#search-panel').isVisible(),role==='buyer')
  }
  await page.goto(f.origin+'/home.html')
  await screen('home')
  for(const sku of ['rillo','guardian']){
    const link=page.locator('a[href="/examples/'+sku+'.html"]').first()
    const response=await page.goto(f.origin+await link.getAttribute('href'),{timeout:100000})
    assert.equal(response.status(),200)
    assert.match(await page.locator('body').innerText(),sku==='rillo'?/88\.2%/:/ME Guardian/)
    assert.doesNotMatch(await page.locator('body').innerText(),/\p{Script=Han}/u)
    await page.goto(f.origin+'/home.html')
  }
  await page.goto(f.origin+'/institution.html')
  await page.locator('#auth-gate').waitFor()
  await login('buyer')
  await screen('buyer')
  const sku=live?'guardian':'rillo'
  await page.selectOption('#s-sku',sku)
  await page.selectOption('#s-mode',live?'live':'sample')
  if(live)await page.fill('#s-hashes',payments.join('\n'))
  if(!live){
    await page.route('**/api/commerce/search',async route=>{
      await page.selectOption('#s-mode','live')
      await route.fulfill({json:{source:'sample',records:1}})
    },{times:1})
    await page.click('#s-submit')
    await page.waitForFunction(()=>!document.getElementById('s-submit').disabled)
    assert.equal(await page.locator('#search-result-box').isVisible(),false)
    await page.selectOption('#s-mode','sample')
  }
  const result=page.waitForResponse(r=>r.url().endsWith('/search'),{timeout:180000})
  await page.click('#s-submit')
  const resp=await result
  const s=await resp.json()
  assert.equal(resp.status(),200,s.error)
  assert.equal(s.source,live?'live':'sample')
  await page.fill('#q-case','ME-33')
  await page.selectOption('#q-rail','invoice')
  const offer=page.waitForResponse(r=>r.url().endsWith('/quotes'))
  await page.click('#q-submit')
  const {order,quote}=await (await offer).json()
  const button=text=>page.locator('#detail-actions button').filter({hasText:text})
  await button('Confirm Order').waitFor()
  assert.equal(await page.locator('#search-result-box').isVisible(),false)
  assert.equal(order.subject,s.subject)
  const saved=page.waitForEvent('download')
  await button('quote.json').click()
  const file=await saved
  assert.deepEqual(JSON.parse(await readFile(await file.path(),'utf8')),quote)
  await button('Confirm Order').click()
  await button('Pick Up Verified').waitFor()
  const receipt=page.waitForResponse(r=>r.url().endsWith('/pickup'))
  await button('Pick Up Verified').click()
  const pack=await (await receipt).json()
  const checked=await verifyDelivery(pack,quote,f.merchant.signer.address)
  assert.equal(pack.manifest.delivery.value.payment,'due')
  assert.equal(checked.signedFiles,'match')
  assert.equal(pack.report.subject.value,s.subject)
  await page.locator('#pickup-box a[download="manifest.json"]').waitFor()
  for(const ext of ['pdf','html']){
    const saved=page.waitForEvent('download')
    await page.locator('#pickup-box a[download="'+sku+'.'+ext+'"]').click()
    assert.ok((await readFile(await (await saved).path())).equals(Buffer.from(pack[ext],'base64')))
  }
  await screen('delivery')
  const ack=page.waitForResponse(r=>r.url().endsWith('/ack'))
  await page.locator('#pickup-box button').click()
  assert.equal((await (await ack).json()).received,true)
  await button('Pick Up Again').waitFor()
  await login('reader')
  await page.fill('#filter-search','ME-33')
  await page.locator('#order-list button').first().click()
  await button('Pick Up Again').click()
  await page.locator('#pickup-box a[download="manifest.json"]').waitFor()
  await login('finance')
  assert.equal(await page.locator('#pickup-box').isVisible(),false)
  assert.equal(await page.locator('#payment-guide').isVisible(),false)
  await screen('finance')
  assert.deepEqual(errors,[])
  const summary={sku,source:s.source,asOf:s.asOf,height:s.height,records:s.records,order:order.id,
    payment:'invoice due',issuer:'local-demo',signedFiles:checked.signedFiles,acknowledged:true,errors}
  console.log(summary)
  await writeFile(dir+'/result.json',JSON.stringify(summary,null,2)+'\n')
}finally{
  await browser?.close()
  await cleanup?.()
}
