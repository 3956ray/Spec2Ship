import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {origin} from '../../src/feed/model.mjs'

const out='tmp/assessment-ui'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:910}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.name))
    const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.goto(origin+'/',{timeout:90000})
    await fits()
    await page.click('a[href="/assessments.html"]')
    for(let n=0;n<4;n++){
      await page.waitForSelector('#public-body:visible, #public-error:visible',{timeout:32000})
      if(await page.isVisible('#public-body'))break
      const message=await page.innerText('#public-error')
      assert(n<3&&/503|timed out/.test(message),message)
      await new Promise(resolve=>setTimeout(resolve,6000))
      await page.click('#btn-refresh')
    }
    const summary=await page.innerText('#status-strip')
    await fits()
    assert(await page.isHidden('#private-body'))
    await page.screenshot({path:out+'/'+width+'.png',fullPage:true})
    if(await page.isEnabled('#btn-private')){
      await page.click('#btn-private')
      await page.waitForSelector('#private-alert')
      assert.match(await page.innerText('#private-alert'),/sign in/i)
      assert(await page.isHidden('#private-body'))
    }
    await page.route('**/api/assessments',route=>route.fulfill({status:503,body:'{}'}))
    await page.click('#btn-refresh')
    await page.waitForSelector('#public-error')
    assert(await page.isHidden('#private-body')&&await page.isHidden('#public-body'))
    assert.deepEqual(errors,[])
    await page.close()
    console.log(width,summary.replaceAll('\n',' '),'offline cleared')
  }
}finally{await browser.close()}
