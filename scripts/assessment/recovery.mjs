// Local UI failure drill. No network, private scores or transaction signing.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import p from '../../src/assessment/deployment.json' with {type:'json'}
import run from '../../docs/risk-passport/assessment-run.json' with {type:'json'}
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:390,height:900}})
  let reads=0,privateReads=0
  const now=Date.now()
  const v=run.callbacks[1]
  const tick=()=>new Date(now).toISOString()
  const data={chainId:400,registry:p.registry,oracle:p.oracle,lender:p.lender,
    checkedAt:tick(),institutionActive:true,request:{id:1,status:'Active',fee:'0.02',
    version:v.version,meets:v.outcome===2,digest:v.digest,validUntil:new Date(now+3600000).toISOString(),
    monitorUntil:null,monitoring:false,height:v.height,checkedAt:tick(),checks:2,requestTx:run.request,callbackTx:v.tx}}
  await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    if(['/assessments.html','/assets/assessments.js','/assets/assessments.css'].includes(path))
      return route.fulfill({path:resolve('web'+path)})
    if(path==='/api/assessments'){
      if(++reads===1)return route.fulfill({status:503,json:{}})
      return route.fulfill({json:data})
    }
    if(path==='/api/commerce/assessments'){
      privateReads++
      return route.fulfill({status:409,json:{}})
    }
    return route.abort()
  })
  await page.goto('https://demo.invalid/assessments.html')
  await page.waitForSelector('#public-error')
  assert(await page.isHidden('#public-body')&&await page.isHidden('#private-body'))
  await page.waitForSelector('#public-body',{timeout:10000})
  assert.equal(reads,2)
  assert.equal(privateReads,0)
  await page.click('#btn-private')
  await page.waitForSelector('#private-alert')
  assert.match(await page.innerText('#private-alert'),/refresh/i)
  assert(await page.isHidden('#private-body'))
  data.institutionActive=false
  Object.assign(data.request,{status:'Refunded',meets:null,fee:'0.00'})
  await page.click('#btn-refresh')
  await page.waitForSelector('#public-body')
  assert.match(await page.innerText('#kv-request'),/refunded · net 0.00 RPTEST/i)
  assert(await page.isDisabled('#btn-private'))
  assert.equal(privateReads,1)
  console.log('Local browser drill passed: 503 recovery, 409 stale state, no automatic private read, refund after revocation')
}finally{await browser.close()}
