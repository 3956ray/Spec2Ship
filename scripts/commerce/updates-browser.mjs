import {chromium} from 'playwright-core'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {lab,sample} from '../../tests/lifecycle-fixture.mjs'
import {ticket} from '../../src/commerce/access.mjs'
import {one} from '../../src/commerce/db.mjs'
import {current} from './monitor.mjs'

const dir='tmp/status-review'
await mkdir(dir,{recursive:true})
const out=await mkdtemp(dir+'/browser-')
console.log(out)
let cleanup,browser
const errors=[],results=[]
try{
  const f=await lab({after:fn=>{cleanup=fn}},{print:true})
  const correction=await sample({error:true,print:true})
  const refresh=await sample({delta:1,print:true})
  const proof=[]
  browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||
    (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'/usr/bin/chromium'),
    headless:true,env:Object.fromEntries(['PATH','HOME','TMPDIR','LANG'].map(k=>[k,process.env[k]||'']))})
  const open=async grant=>{
    const page=await browser.newPage()
    page.setDefaultTimeout(7500)
    await page.route('**/*',r=>r.request().url().startsWith(f.origin+'/')?r.continue():r.abort())
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()])})
    const code=await f.a.transaction(db=>ticket(db,grant.token))
    await page.goto(f.origin+'/api/commerce/login?ticket='+code).catch(()=>{throw Error('Login failed')})
    await page.locator('#app-body').waitFor()
    await page.locator('.order-item').first().click()
    return page
  }
  const buyer=await open(f.buyer),reader=await open(f.reader),finance=await open(f.finance)
  const status=page=>page.locator('#report-status-card')
  const waitText=(page,text)=>status(page).getByText(text,{exact:true}).waitFor()
  const save=async(page,name)=>{
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:width===390?844:960})
      await page.evaluate(()=>window.scrollTo(0,0))
      const observed=await page.evaluate(()=>document.documentElement.scrollWidth)
      results.push({name,width,observed})
      assert.equal(observed,width)
      await page.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true})
    }
  }
  const pdf=buyer.locator('a[download="指定地址风险护照.pdf"]')
  const pickup=buyer.locator('#detail-actions button').filter({hasText:'取件'})
  await waitText(buyer,'当前有效')
  await pickup.click()
  await pdf.waitFor()
  await buyer.getByRole('button',{name:'确认收件',exact:true}).click()
  await buyer.getByRole('button',{name:'重新取件'}).waitFor()
  proof.push(await current(f.ctx,f.original))
  proof.push(await f.change('correction',f.root,correction,'更正一笔借款操作的结果'))
  await waitText(buyer,'已有新版')
  await buyer.locator('#alerts-panel').waitFor()
  assert.equal(await pickup.count(),0)
  assert.equal(await pdf.count(),0)
  assert.match(await status(buyer).textContent(),/88\.2.*86\.3/)
  await save(buyer,'01-correction')
  await buyer.getByRole('button',{name:/免费领取更正版/}).click()
  await pdf.waitFor()
  assert.equal(await buyer.locator('a[download]').count(),4)
  await buyer.getByRole('button',{name:/确认收件.*更正/}).click()
  await buyer.getByRole('button',{name:/确认收件.*更正/}).waitFor({state:'hidden'})
  await buyer.getByRole('button',{name:'已读',exact:true}).click()
  await buyer.locator('#alerts-panel').waitFor({state:'hidden'})
  await reader.locator('#alerts-panel').waitFor()
  proof.push(await current(f.ctx,f.original))
  proof.push(await f.change('refresh',correction.trust.htmlSha256,refresh,'更新观察范围，已重新计算评分'))
  const offer=buyer.getByRole('button',{name:'获取新版报价'})
  await offer.waitFor()
  await status(reader).getByText(/请联系采购/).waitFor()
  assert.equal(await reader.getByRole('button',{name:'获取新版报价'}).count(),0)
  assert.equal(await status(finance).isVisible(),false)
  assert.equal(await finance.locator('#alerts-panel').isVisible(),false)
  await save(buyer,'02-refresh')
  await save(reader,'03-reader')
  await save(finance,'04-finance')
  await offer.click()
  await buyer.getByRole('button',{name:'确认下单'}).waitFor()
  const summary=await one(f.b.pool,`SELECT (SELECT count(*) FROM ledger) billed,
    (SELECT count(*) FROM orders WHERE state='quoted') quotes,
    (SELECT count(*) FROM audit WHERE event='acknowledged') receipts`)
  assert.deepEqual(summary,{billed:'1',quotes:'1',receipts:'2'})
  proof.push(await current(f.ctx,f.original))
  await buyer.locator('.order-item').last().click()
  await offer.waitFor()
  proof.push(await f.change('revoked',refresh.trust.htmlSha256,undefined,'数据来源已撤回，请停止使用本系列报告'))
  await waitText(buyer,'已撤销')
  await waitText(reader,'已撤销')
  assert.doesNotMatch(await buyer.locator('#status-banner').innerText(),/请核对后决定是否确认下单/)
  await buyer.locator('.order-item').first().getByText('已过期',{exact:true}).waitFor()
  assert.equal(await offer.count(),0)
  assert.equal(await buyer.locator('a[download]').count(),0)
  assert.equal(await buyer.getByRole('button',{name:/免费领取更正版/}).count(),0)
  await save(buyer,'05-revoked')
  proof.push(await current(f.ctx,f.original))
  assert.deepEqual(errors,[])
  const evidence={synthetic:true,merchant:f.ctx.pin,summary,proof,results,errors}
  await writeFile(out+'/evidence.json',JSON.stringify(evidence,null,2)+'\n')
  console.log({summary,results,errors})
}finally{
  if(errors.length)console.error(errors)
  await browser?.close()
  await cleanup?.()
}
