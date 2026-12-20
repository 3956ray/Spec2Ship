import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {runInNewContext} from 'node:vm';
import {readFile} from 'node:fs/promises';
import {collection,freezeProtocol,inspectProtocol} from '../src/passport/protocol/index.mjs';
import {originalBehaviorPolicy,aggregate,gradeBands,evaluate} from '../src/passport/protocol/behavior.mjs';
import {analyzeRillo} from '../src/passport/protocol/rillo.mjs';
import {snapshot,samples} from '../scripts/protocol/samples.mjs';
import {render} from '../scripts/delivery/report.mjs';
import {demoPair,receive} from '../scripts/delivery/pair.mjs';
import {createPreview} from '../web/delivery-api.mjs';

const opts={reportId:'RP-EN',purpose:'local-demo',revision:1,issuer:'0x0000000000000000000000000000000000000001'};
const visible=html=>html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,'');
const json=(html,id)=>html.split(`<script id="${id}" type="application/json">`)[1].split('</script>')[0];

test('P31: the four protocol snapshots have complete English print, interactive and transaction copy',async()=>{
  for(const name of samples){
    const model=freezeProtocol(await snapshot(name),opts);
    const before=JSON.stringify(model);
    const lang='en',pdfFile=model.protocolInput.kind+'.pdf';
    for(const print of [true,false]){
      const en=render(model,print,{lang,pdfFile}),zh=render(model,print);
      assert.doesNotMatch(visible(en),/\p{Script=Han}/u);
      assert.doesNotMatch(visible(zh),/核验|复核|身份与授权线索|逐笔证据|逐笔交易索引|暂定/);
      assert.ok(en.includes(name==='guardian'?'ME Guardian Report':'Rillo Address Activity Report'));
      assert.ok(zh.includes(name==='guardian'?'ME Guardian 报告':'Rillo 地址行为报告'));
      assert.ok(visible(en).includes('Identity and authorization'));
      assert.equal((visible(en).match(/Score =/g)||[]).length,name==='guardian'?0:1);
      assert.equal((en.match(/<span data-grade=/g)||[]).length,name==='guardian'?0:5);
      for(const html of [en,zh]){
        const letters=[...html.matchAll(/<span\b[^>]*class="grade"[^>]*>([^<]*)<\/span>/g)].map(m=>m[1]);
        assert.deepEqual(letters,name==='agent'?['B']:[]);
        assert.doesNotMatch(visible(html),/Grade B\b|B\s*级/);
        if(name==='agent'){
          const card=visible(html.match(/<div class="execution"[^>]*>[\s\S]*?<\/aside>/)[0]);
          assert.match(card,/B\s*88\.2%/);
          assert.doesNotMatch(card,/Activity score|地址行为分|\/\s*100/);
          assert.ok(card.includes(html===en?'3 categories · 85% of total weight':'3 项可评，覆盖权重 85%'));
        }
      }
      if(print) assert.match(visible(en),/Transaction index/);
      else {
        assert.ok(en.includes(`href="${pdfFile}"`));
        assert.doesNotMatch(visible(en),/4\/6.*85.*88\.2/);
        assert.deepEqual(JSON.parse(json(en,'protocol-data')).protocol,model.protocol);
        assert.ok(visible(en).includes('All transactions'));
        for(const r of JSON.parse(json(en,'display-rows'))){
          for(const key of ['review','role','action','detail','authorization','chainText','resultText']){
            assert.doesNotMatch(r[key]??'',/\p{Script=Han}/u);
          }
        }
      }
    }
    assert.equal(JSON.stringify(model),before);
    assert.throws(()=>render(model,false,{lang:'xx'}));
    assert.throws(()=>render(model,false,{lang,pdfFile:'../other.pdf'}));
  }
});

test('P31: grade boundaries use full precision. Historical editions keep the original three bands',async()=>{
  const rows=Array.from({length:1000},(_,id)=>({id,txHash:String(id),time:new Date(id*86400000).toISOString()}));
  for(const [good,grade] of [[1000,'A'],[950,'A'],[949,'B'],[800,'B'],[799,'C'],[700,'C'],[699,'D'],[600,'D'],[599,'F'],[0,'F']]){
    const dims=Object.keys(originalBehaviorPolicy.weights).map(key=>({key,ids:rows.map(r=>r.id),good,total:1000,pending:[]}));
    assert.equal(aggregate(dims,rows).grade,grade);
    assert.equal(aggregate(dims,rows,{},originalBehaviorPolicy).grade,good>=800?grade:'C');
  }
  assert.equal(gradeBands(originalBehaviorPolicy).length,3);
  const raw=await snapshot('agent'),m=freezeProtocol(raw,opts);
  const p=analyzeRillo(raw,{legacy:false});
  delete p.addressScore;
  p.identity.erc8004=null;
  m.protocol=evaluate(p,false,originalBehaviorPolicy);
  m.ruleVersion=originalBehaviorPolicy.version;
  m.scoring.policy=originalBehaviorPolicy;
  m.scoring.protocol=m.protocol.score;
  inspectProtocol(m);
  assert.match(m.protocol.score.formula,/4\/6.*85.*88\.2/);
  assert.equal((render(m).match(/<span data-grade=/g)||[]).length,3);
  m.ruleVersion='rp-behavior/2';
  assert.throws(()=>inspectProtocol(m));
});

test('P31: one snapshot caches separate signed language pairs and cannot substitute a PDF',async()=>{
  // Use distinct stand-in bytes here. Real A4 PDFs are checked in the submission audit.
  const service=createPreview((c,options)=>demoPair(c,options,async (m,v)=>Buffer.from(render(m,true,v))));
  const {previewToken:token}=service.remember(collection(await snapshot('guardian')));
  async function request(lang,expected=200) {
    const req=Object.assign(Readable.from([JSON.stringify({token,lang})]),{method:'POST',headers:{
      host:'localhost',origin:'http://localhost','content-type':'application/json'}});
    let data;
    await service.handle(req,{writeHead(n){assert.equal(n,expected)},end(s){data=JSON.parse(s)}});
    return data;
  }
  const en=await request('en'),zh=await request('zh-CN');
  assert.deepEqual(en,await request('en'));
  assert.deepEqual(zh,await request(undefined));
  await request('xx',400);
  assert.equal(en.basename,'guardian');
  const html=Buffer.from(en.html,'base64'),pdf=Buffer.from(en.pdf,'base64');
  assert.match(html.toString(),/Verify the PDF/);
  assert.doesNotMatch(visible(html.toString()),/\p{Script=Han}/u);
  assert.equal((await receive(html,pdf,en.trust)).signedFiles,'match');
  await assert.rejects(receive(html,Buffer.from(zh.pdf,'base64'),en.trust));
  const report=html.toString();
  const code=await readFile(new URL('../scripts/delivery/protocol-view.js',import.meta.url),'utf8');
  const fields=Object.fromEntries(['protocol-data','display-rows','list','count','search','filter-result'].map(id=>[id,{value:'',addEventListener(k,f){this[k]=f}}]));
  for(const id of ['protocol-data','display-rows']) fields[id].textContent=json(report,id);
  runInNewContext(code,{document:{documentElement:{lang:'en'},getElementById:id=>fields[id],querySelectorAll:()=>[],addEventListener(){}}});
  assert.match(fields.list.innerHTML,/Transaction details/);
  assert.doesNotMatch(visible(fields.list.innerHTML),/\p{Script=Han}/u);
  fields.search.value='blocked';
  fields.search.input();
  assert.equal(fields.count.textContent,'Showing 2 of 3 records');
  fields.search.value='no-match-now';
  fields.search.input();
  assert.match(fields.list.innerHTML,/No matches/);
});

test('P31: conflicting grants, frozen-only and missing history remain readable in both languages',async()=>{
  for(const state of ['conflict','frozen-only','partial','guardian-gap']){
    const raw=await snapshot(state==='guardian-gap'?'guardian':'agent');
    if(state==='conflict'){
      // Remove the second grant, leaving borrowing attempts against the revoked line.
      raw.context.records=raw.context.records.filter(r=>r.height!==5788665);
      raw.context.candidates=raw.context.candidates.filter(([height])=>height!==5788665);
    }else if(state==='frozen-only'){
      const e=JSON.parse(Buffer.from(raw.evidence,'base64'));
      raw.records=[raw.records[12]];
      e.matches=[e.matches[12]];
      raw.report.activities=[raw.report.activities[12]];
      e.blocks=e.blocks.filter(b=>b.height===raw.records[0].height);
      Object.assign(e.coverage,{matchedMessages:1,matchedTransactions:1,blocksRead:1,confirmedOutputs:0});
      raw.report.coverage=e.coverage;
      const bytes=Buffer.from(JSON.stringify(e));
      raw.report.sources[0].sha256=createHash('sha256').update(bytes).digest('hex');
      raw.evidence=bytes.toString('base64');
      Object.assign(raw.context,{candidates:[],records:[],blocks:[]});
    }else if(state==='partial')raw.context.index.complete=false;
    else raw.history.available=false;
    const model=freezeProtocol(raw,opts);
    inspectProtocol(model);
    assert.equal(model.protocol.score.grade,null,state);
    if(state==='conflict')assert.ok(model.protocol.rows.some(r=>r.proof.permission==='conflict'));
    if(state==='frozen-only')assert.equal(model.protocol.score.sample,0);
    for(const print of [true,false]){
      const html=render(model,print,{lang:'en'});
      const view=visible(html)+(print?'':json(html,'display-rows'));
      assert.doesNotMatch(visible(html),/\p{Script=Han}/u);
      assert.doesNotMatch(visible(render(model,print)),/核验|复核|暂定/);
      if(state==='conflict')assert.match(view,/Review revocation, expiry and borrowing limit/);
      if(state==='frozen-only')assert.match(view,/No eligible transactions · 1 blocked during a freeze/);
      if(state==='partial'||state==='guardian-gap')assert.match(view,/Partial coverage/);
    }
  }
});
