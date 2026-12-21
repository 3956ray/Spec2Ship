
import {chromium} from 'playwright-core'
import {mkdir,mkdtemp} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {ticket} from '../../src/commerce/access.mjs'
import {connect} from '../../src/commerce/db.mjs'
import {config} from './local.mjs'

// Only perform read, filtering and repeat pickup against an existing local test institution.
const store=connect(),origin='http://127.0.0.1:'+Number(process.env.RP_PORT||4850)
const dir='tmp/commerce-review'
await mkdir(dir,{recursive:true})
const out=await mkdtemp(dir+'/browser-')
console.log(out)
const browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||
  (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'/usr/bin/chromium'),
  headless:true,env:Object.fromEntries(['PATH','HOME','TMPDIR','LANG'].map(k=>[k,process.env[k]||'']))})
try{
  for(const role of ['buyer','reader','finance']){
    const grant=await config(role)
    const auth=await store.transaction(db=>ticket(db,grant.token))
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
    page.setDefaultTimeout(6000)
    await page.goto(origin+'/api/commerce/login?ticket='+auth).catch(()=>{throw Error('Login failed')})
    await page.locator('#app-body').waitFor()
    assert.equal(await page.locator('#quote-panel').isVisible(),role==='buyer')
    assert.equal(await page.locator('#entries-panel').isVisible(),role==='finance')
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:width===390?844:960})
      const search=page.locator('#filter-search')
      await search.fill('no-match-99999999')
      assert.equal(await page.locator('.order-item').count(),0)
      await search.fill(process.argv[2]||'')
      const card=page.locator('.order-item').first()
      await card.click()
      const pickup=page.locator('#detail-actions button').filter({hasText:'取件'})
      if(role==='finance')assert.equal(await pickup.count(),0)
      else{
        await pickup.click()
        await page.locator('a[download="指定地址风险护照.pdf"]').waitFor()
        assert.ok(await page.locator('a[download]').count()>=4)
      }
      await page.evaluate(()=>window.scrollTo(0,0))
      await page.screenshot({path:out+'/'+role+'-'+width+'.png',fullPage:true})
      const observed=await page.evaluate(()=>document.documentElement.scrollWidth)
      console.log({role,width,observed,errors})
      if(observed!==width||errors.length)process.exitCode=1
    }
    await page.close()
  }
}finally{await browser.close();await store.close()}
