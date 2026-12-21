import {chromium} from 'playwright-core'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const base=process.argv[2]??'http://127.0.0.1:4187'
const out=process.argv[3]??'tmp/registry-check'
const pins=JSON.parse(await readFile('web/registry-evidence.json','utf8'))
const links=[...pins.steps.flatMap(s=>[s.explorer,s.checkExplorer]),...pins.deployments.map(s=>s.explorer)]
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  for (const [name,width,height] of [['desktop',1440,810],['mobile',390,844]]) {
    const page=await browser.newPage({viewport:{width,height}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base+'/',{timeout:90000})
    const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow on '+page.url())
    await fits()
    await page.locator('a[href="/registry.html"]').click()
    await page.waitForSelector('#steps-list .step-card',{timeout:16000})
    const steps=page.locator('#steps-list .step-card')
    assert.equal(await steps.count(),3)
    for(const [i,s] of pins.steps.entries()){
      const txt=await steps.nth(i).innerText()
      for(const t of [s.action,s.decision,s.score===null?'Score unavailable':String(s.score)])assert(txt.includes(t),t)
    }
    assert.deepEqual(await page.locator('a[href*="explorer-testnet.me"]').evaluateAll(as=>as.map(a=>a.href)),links)
    await page.waitForSelector('#live-body:visible, #live-error:visible')
    if(await page.locator('#live-error').isVisible())await page.locator('#btn-check-chain').click()
    const live=page.locator('#live-body')
    await live.waitFor({state:'visible',timeout:18000})
    assert.match(await live.innerText(),/Revoked/)
    assert.doesNotMatch(await live.innerText(),/88\.2|94\.1/)
    await fits()
    await page.screenshot({path:out+'/'+name+'.png',fullPage:true})
    await page.route('**/api/registry',route=>route.fulfill({status:503,json:{error:'Live verification unavailable.'}}))
    await page.locator('#btn-check-chain').click()
    await page.locator('#live-error').waitFor({state:'visible'})
    assert(await live.isHidden())
    assert.equal(await steps.count(),3)
    await fits()
    assert.deepEqual(errors,[])
    console.log(name,'PASS',base,'8 links, historical decisions, live revocation and read failure')
    await page.close()
  }
} finally {await browser.close()}
