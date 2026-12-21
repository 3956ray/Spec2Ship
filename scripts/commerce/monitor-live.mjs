// Opt-in, read-only public RPC and isolated PostgreSQL. Never touch a real order.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {lab} from '../../tests/lifecycle-fixture.mjs'
import {ticket} from '../../src/commerce/access.mjs'
import {configure,tick} from '../../src/commerce/monitoring.mjs'
import {follow,hubBlock} from '../protocol/follow.mjs'
import {readGuardian} from '../protocol/evm.mjs'
import {readRillo} from '../protocol/hub.mjs'
import {accounts,payments} from '../../src/passport/protocol/config.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {demoPair} from '../delivery/pair.mjs'
import {current,watch,inbox} from './monitor.mjs'

await mkdir('tmp/monitor27',{recursive:true})
const dir=await mkdtemp('tmp/monitor27/live-')
console.log(dir)
async function visualize(f,name){
  const browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||
    (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'/usr/bin/chromium'),
    env:Object.fromEntries(['PATH','HOME','LANG','TMPDIR'].map(k=>[k,process.env[k]||'']))})
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url().startsWith(f.origin+'/')?r.continue():r.abort())
    const code=await f.a.transaction(db=>ticket(db,f.reader.token))
    await page.goto(f.origin+'/api/commerce/login?ticket='+code).catch(()=>{throw Error('Login failed')})
    await page.locator('.order-item').first().click()
    await page.locator('.monitor-box').waitFor({timeout:8000})
    await page.locator('.alert-obs').waitFor({timeout:8000})
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      const height=await page.evaluate(()=>document.documentElement.scrollHeight)
      await page.setViewportSize({width,height})
      await page.screenshot({path:dir+'/'+name+'-'+width+'.png'})
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
async function run(guardian){
  const name=guardian?'guardian':'rillo'
  const start=guardian?await readGuardian([payments[0]]):await readRillo(accounts.agent,undefined,await hubBlock(5792424))
  const original=collection(start)
  let cleanup,listener
  const stop=new AbortController()
  try{
    const initialPair=await demoPair(original)
    const f=await lab({after:fn=>{cleanup=fn}},{guardian,initialPair})
    await f.a.transaction(db=>configure(db,f.id,true))
    const before=(await current(f.ctx,f.original)).value
    let received
    const ready=Promise.withResolvers(),done=Promise.withResolvers()
    let calls=0
    listener=watch(f.ctx,box=>{
      if(++calls===2)ready.resolve()
      if(box.items.length){
        received=box.items[0]
        stop.abort()
        done.resolve()
      }
    },{signal:stop.signal}).catch(e=>{ready.reject(e);done.reject(e)})
    await Promise.race([ready.promise,timeout()])
    const run=await tick(f.b,f.merchant,follow)
    assert.ok(run.change)
    await Promise.race([done.promise,timeout()])
    const after=(await current(f.ctx,f.original)).value
    assert.equal(received.id,run.change)
    assert.equal(received.orderId,f.id)
    assert.deepEqual(received.score,after.latestScore)
    assert.equal(received.scoreChanged,!guardian)
    assert.equal((await inbox(f.ctx)).items[0].id,run.change)
    const {rows:[{html,pdf}]}=await f.a.pool.query('SELECT html,pdf FROM artifacts WHERE digest=$1',[after.latestTrust.htmlSha256])
    const ledger=await f.a.pool.query('SELECT kind FROM ledger')
    assert.deepEqual(ledger.rows,[{kind:'invoice'}])
    const evidence={source:'ME testnet historical catch-up',testedAt:new Date(),merchant:f.ctx.pin,
      before:before.score,after:after.latestScore,baseline:before.throughHeight,
      cutoff:after.latestHeight,monitor:after.monitor,notification:received.proof,orders:ledger.rows,
      signedInbox:true,reconnected:true}
    console.log(name,before.score,after.latestScore,after.monitor,received.observation)
    await writeFile(dir+'/'+name+'.json',JSON.stringify(evidence,null,2))
    await writeFile(dir+'/'+name+'.html',html)
    await writeFile(dir+'/'+name+'.pdf',pdf)
    if(guardian){
      let last=run
      for(let n=0;n<50&&last.behind;n++){
        await f.b.pool.query('UPDATE report_monitors SET due=now()')
        last=await tick(f.b,f.merchant,follow)
        assert.equal(last.change,null,'Additional live behavior detected, review new event')
      }
      assert.equal(last.behind,false)
      evidence.caughtUp=(await current(f.ctx,f.original)).value.monitor
      console.log(name,'caught up',last.height)
      await writeFile(dir+'/'+name+'.json',JSON.stringify(evidence,null,2))
    }
    await visualize(f,name)
    await f.post('/alerts/'+received.id+'/ack',{})
    assert.equal((await inbox(f.ctx)).items.length,0)
    await listener
    evidence.acked=true
    evidence.browserWidths=[1440,390]
    await writeFile(dir+'/'+name+'.json',JSON.stringify(evidence,null,2))
    console.log(name,'PASS 1440/390 + ack')
  }finally{
    stop.abort()
    await cleanup?.()
  }
}
function timeout(){
  return new Promise((_,reject)=>setTimeout(()=>reject(Error('Agent notification timeout')),15000).unref())
}
const results=await Promise.allSettled([run(false),run(true)])
for(const r of results)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}
