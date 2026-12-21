import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {origin} from '../../src/feed/model.mjs'

const out='tmp/feed-check'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:880}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.goto(origin+'/',{timeout:90000})
    await fits()
    await page.locator('a[href="/feed.html"]').first().click()
    await page.waitForSelector('#live-body:visible, #live-error:visible',{timeout:30000})
    const body=page.locator('#live-body')
    if(!await body.isVisible())await page.locator('#btn-refresh').click()
    await body.waitFor({state:'visible',timeout:30000})
    const cards=page.locator('.history-card')
    const count=await cards.count()
    assert(count>=2)
    assert.match(await cards.first().innerText(),/85\.8/)
    assert.match(await cards.nth(1).innerText(),/88\.2/)
    const live=await body.innerText()
    if(!live.includes('Active'))assert.match(live,/Score unavailable/)
    await fits()
    await page.screenshot({path:out+'/'+width+'.png',fullPage:true})
    await page.route('**/api/feed',r=>r.fulfill({status:503,json:{}}))
    await page.locator('#btn-refresh').click()
    await page.locator('#live-error').waitFor({state:'visible'})
    assert(await body.isHidden())
    assert.equal(await cards.count(),count)
    await fits()
    assert.deepEqual(errors,[])
    console.log(width,count,live.slice(0,90),'503 PASS')
    await page.close()
  }
}finally{await browser.close()}
