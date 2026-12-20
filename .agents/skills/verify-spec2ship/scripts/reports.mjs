import {chromium} from 'playwright-core'
import {readFile,access,mkdtemp,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readPairBundle} from '../../../../scripts/verify-pair.mjs'
import {receive} from '../../../../scripts/delivery/pair.mjs'
import {render} from '../../../../scripts/delivery/report.mjs'

// For our own locally built testnet sample package only, with the project root as cwd.
const base=process.argv[2]
if(!base) throw Error('Pass a locally built reports:package directory')
await mkdir('tmp',{recursive:true})
const dir=await mkdtemp('tmp/report-audit-')+'/'
console.log('Screenshots',dir)
const models=new Map()
for(const lang of ['en','zh-CN'])for(const key of ['rillo','guardian']){
  const html=await readFile(base+'/'+lang+'/'+key+'.html')
  const pdf=await readFile(base+'/'+lang+'/'+key+'.pdf')
  const trust=JSON.parse(await readFile(base+'/verification/'+lang+'-'+key+'.trust.json'))
  assert.equal((await receive(html,pdf,trust)).signedFiles,'match')
  const other=await readFile(base+'/'+(lang==='en'?'zh-CN':'en')+'/'+key+'.pdf')
  await assert.rejects(receive(html,other,trust))
  models.set(lang+key,JSON.parse(Buffer.from(readPairBundle(html).data,'base64')))
}
const browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR}})
const errors=[]
const expect=(cond,...msg)=>{if(!cond)errors.push(msg)}
try{
for(const lang of ['en','zh-CN']){
for(const width of [390,1440]){
 const page=await browser.newPage({offline:true,viewport:{width,height:950}})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(r.url().startsWith('http'))errors.push(r.url())})
 const inspect=async(label)=>{
  const info=await page.evaluate(()=>({over:document.documentElement.scrollWidth-window.innerWidth,
   txt:document.body.innerText+' '+[...document.querySelectorAll('[aria-label],[placeholder]')].map(e=>e.ariaLabel||e.placeholder).join(' '),
   clipped:[...document.querySelectorAll('span,small,.points,button,.badge,summary,h1,h2,strong,code,.line b,.card')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).slice(0,5).map(e=>[e.className,e.innerText.slice(0,44),e.scrollWidth-e.clientWidth])}))
  expect(!info.over,label,width,info.over)
  expect(!info.clipped.length,label,width,info.clipped)
  const bad=info.txt.match(lang==='en'?/.{0,8}\p{Script=Han}.{0,22}/gu:/.{0,8}(核验|复核|线索|暂定|逐笔证据|逐笔交易索引).{0,12}/g)
  expect(!bad,label,bad?.slice(0,3))
 }
 if(lang==='en'){
  await page.goto(pathToFileURL(base+'/en/index.html').href)
  await inspect('home')
  for(const file of await page.locator('a').evaluateAll(els=>els.map(a=>a.href)))await access(new URL(file))
  await page.screenshot({path:dir+'home'+width+'.png',fullPage:true})
 }
 for(const key of ['rillo','guardian']){
  const id=lang+key+width
  await page.goto(pathToFileURL(base+'/'+lang+'/'+key+'.html').href)
  assert.equal(await page.locator('.pdf-link').getAttribute('href'),key+'.pdf')
  await inspect(id+' overview')
  await page.screenshot({path:dir+id+'.png',fullPage:true})
  if(key==='rillo'){
    const colors=await page.locator('.grade-scale span').evaluateAll(els=>els.map(e=>getComputedStyle(e).color))
    expect(new Set(colors).size===5,id,colors)
    const letter=page.locator('.grade')
    assert.equal(await letter.getAttribute('data-grade'),'B')
    assert.equal(await letter.innerText(),'B')
    const style=await letter.evaluate(el=>{
      const s=getComputedStyle(el)
      return [s.color,s.backgroundColor,s.borderWidth]
    })
    assert.deepEqual(style,[colors[1],'rgba(0, 0, 0, 0)','0px'])
    const score=page.locator('.execution')
    assert.equal(await score.locator('.points').innerText(),'88.2%')
    assert.doesNotMatch(await score.innerText(),/Activity score|地址行为分|\/\s*100/)
    const note=score.locator('.exec-counts')
    assert.ok((await note.innerText()).includes(lang==='en'?'3 categories · 85% of total weight':'3 项可评，覆盖权重 85%'))
    const [valueBox,gradeBox,noteBox]=await Promise.all([score.locator('.points').boundingBox(),letter.boundingBox(),note.boundingBox()])
    expect(Math.abs(gradeBox.x-noteBox.x)<=2 && Math.abs(valueBox.x+valueBox.width-noteBox.x-noteBox.width)<=2,id,'grade and score at opposite edges')
    expect(Math.abs(gradeBox.y+gradeBox.height-valueBox.y-valueBox.height)<=3 && noteBox.y>=valueBox.y+valueBox.height-1,id,'grade alignment and coverage below')
    await score.screenshot({path:dir+id+'-score.png'})
    await page.locator('[data-jump-id="T11"]').first().click()
    assert.equal(await page.locator('#list article').count(),1)
    await page.fill('#search','T09')
    assert.equal(await page.locator('#list article').count(),1)
    await page.click('#reset')
  } else assert.equal(await page.locator('.grade,.grade-scale').count(),0)
  for(const tab of ['timeline','ledger','scope']){
    await page.click('#tab-'+tab)
    if(tab==='ledger'){
      const articles=page.locator('#list article')
      assert.equal(await articles.count(),key==='rillo'?17:3)
      await page.locator('details').evaluateAll(es=>es.forEach(e=>e.open=true))
      await inspect(id+' open')
      await page.fill('#search','__noMatches__');assert.equal(await articles.count(),0)
      await inspect(id+' empty')
      await page.click('#reset')
      await page.selectOption('#filter-result','拒绝')
      assert.equal(await articles.count(),key==='rillo'?1:2)
      await page.locator('#list details').first().locator('summary').first().click()
      if(lang==='en'&&key==='guardian'&&width===390)await page.screenshot({path:dir+'blocked.png',fullPage:true})
    }
    if(tab==='scope'){
      await page.locator('.tech-details summary').click()
      const pdf=await readFile(base+'/'+lang+'/'+key+'.pdf')
      for(const valid of [true,false]){
       if(!valid)pdf[200]^=1
       await page.locator('#verify-paired-pdf').setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:pdf})
       const prefix=lang==='en'?(valid?'Verified.':'Verification failed.'):(valid?'核对通过':'核对失败')
       await page.waitForFunction(p=>document.querySelector('#paired-result').textContent.startsWith(p),prefix,{timeout:3000})
       await inspect(id+' verify')
      }
    }
    await inspect(id+' '+tab)
  }
  if(width===1440){
    await page.emulateMedia({media:'print'})
    await page.setViewportSize({width:794,height:1123})
    await page.setContent(render(models.get(lang+key),true,{lang,pdfFile:key+'.pdf'}))
    const gaps=await page.locator('article').evaluateAll(els=>els.map(a=>Math.round(a.lastElementChild.getBoundingClientRect().top-a.lastElementChild.previousElementSibling.getBoundingClientRect().bottom)))
    if(lang==='en'){
      const breaks=await page.evaluate(()=>[...document.querySelectorAll('th')].flatMap(cell=>{
        const range=new Range(),bad=[];
        for(const part of cell.textContent.matchAll(/\S+/g)){
          range.setStart(cell.firstChild,part.index); range.setEnd(cell.firstChild,part.index+part[0].length)
          if(range.getClientRects().length>1)bad.push(part[0])
        }
        return bad;
      }))
      expect(!breaks.length,id,'split words in headings',breaks)
      expect(await page.locator('table').evaluate(el=>el.getBoundingClientRect().right<=el.parentNode.getBoundingClientRect().right+1),id,'table width')
    }
    console.log(id,'footer clearance',gaps.join(','))
    expect(Math.min(...gaps)>=8,id,gaps)
    await page.setViewportSize({width,height:950})
    await page.emulateMedia({media:'screen'})
  }
 }
 await page.close()
}
}
}finally{await browser.close();console.log('issues',errors.length,JSON.stringify(errors).slice(0,1800));if(errors.length)process.exitCode=1}
