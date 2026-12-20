import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {analyze,collection,freezeProtocol} from '../src/passport/protocol/index.mjs';
import {scoreProtocol} from '../src/passport/protocol/score.mjs';
import {snapshot,samples} from '../scripts/protocol/samples.mjs';
import {demoPair,receive} from '../scripts/delivery/pair.mjs';
import {inspect} from '../scripts/delivery/freeze.mjs';
import {render} from '../scripts/delivery/report.mjs';
import {createProtocolHandler} from '../web/protocol-api.mjs';
import identity from '../fixtures/protocol/identity.json' with {type:'json'};

test('P16: Rillo counts issued calls, frozen refusal, passive deposits, and late settlements separately',async()=>{
  const p=analyze(await snapshot('agent'));
  assert.deepEqual([p.rows.length,p.outcomes.decided,p.outcomes.successes,p.outcomes.denied,p.score.points,p.score.grade],[17,16,15,1,88.2,'B']);
  assert.equal(p.rows[12].chain,'失败');assert.equal(p.rows[12].result,'拒绝');
  assert.deepEqual(p.outcomes.buckets.excluded,['T01']);
  assert.match(p.rows[12].detail,/冻结/);
  assert.deepEqual(p.rows.filter(r=>r.detail.includes('逾期结清')).map(r=>r.id),['T11','T12']);
  const admin=analyze(await snapshot('rillo'));
  assert.equal(admin.outcomes.decided,7);assert.equal(admin.score.grade,null);
  assert.equal(admin.rows.filter(r=>r.detail.includes('解除')).length,3);
  const keeper=analyze(await snapshot('keeper'));
  assert.equal(keeper.outcomes.decided,4);assert.equal(keeper.score.points,null);
  assert.match(keeper.rows[5].detail,/改为自动还款，逾期结清/);
  assert.equal(keeper.rows.filter(r=>r.detail.includes('已标记违约')).length,2);
});

test('P16: cannot substitute message, block, source or ambiguous business outcomes',async()=>{
  const original=await snapshot('agent');
  for(const mutate of [
    r=>r.message.msg.agent_borrow.amount='500',
    r=>r.position++,
    r=>r.tx=r.tx.slice(0,-10),
    r=>r.code=10,
    r=>{const e=r.events.find(e=>e.type==='wasm');e.attributes.push(e.attributes[1])}]){
      const s=structuredClone(original);mutate(s.records[2]);assert.throws(()=>analyze(s));
    }
  for(const mutate of [
    r=>r.events=r.events.filter(e=>e.type!=='wasm'),
    r=>r.events.find(e=>e.type==='wasm').attributes.find(a=>a.key==='action').value='rillo/repay',
    r=>r.events.find(e=>e.type==='wasm').attributes.find(a=>a.key==='_contract_address').value='other']){
    const s=structuredClone(original);mutate(s.records[2]);
    const p=analyze(s);
    assert.equal(p.rows[2].result,'待核');assert.equal(p.outcomes.decided,15);
    assert.equal(p.score.points,null);
  }
});

test('P16: three mined requests, one execution and two distinct reasons. Replay never increases score',async()=>{
  const s=await snapshot('guardian'),p=analyze(s);
  assert.deepEqual(p.rows.map(r=>r.chain),['成功','成功','成功']);
  assert.deepEqual(p.rows.map(r=>r.result),['成功','拒绝','拒绝']);
  assert.deepEqual(p.rows.map(r=>r.proof.reasonCode),[0,10,2]);
  assert.deepEqual([p.outcomes.decided,p.score.points,p.score.grade],[3,null,null]);
  assert.throws(()=>analyze({...s,requests:[...s.requests,s.requests[0]]}));
  const missing=structuredClone(s);missing.requests[0].receipt.logs=[];
  assert.equal(analyze(missing).outcomes.pending,1);
  const log=s.requests[0].receipt.logs[0];log.data=log.data.slice(0,-1)+'9';
  assert.throws(()=>analyze(s),/Payout/);
});

test('P16 legacy: grade boundaries use unrounded evidence and no data is not a zero',()=>{
  const rows=(n,k)=>Array.from({length:n},(_,i)=>({id:i,key:String(i),result:i<k?'成功':'拒绝'}));
  assert.equal(scoreProtocol([]).points,null);
  assert.equal(scoreProtocol(rows(9,9)).grade,null);
  assert.equal(scoreProtocol(rows(20,19)).grade,'A');
  assert.equal(scoreProtocol(rows(10,8)).grade,'B');
  assert.equal(scoreProtocol(rows(10,7)).grade,'C');
  assert.equal(scoreProtocol(rows(10,0)).points,0);
  assert.throws(()=>scoreProtocol([...rows(2,1),...rows(2,1)]));
});

test('P16: replay four signed protocol editions and reject modified score, scope, HTML and PDF',async()=>{
  for(const sample of samples){
    const input=await snapshot(sample);
    if(sample==='guardian')input.external=identity;
    const m=freezeProtocol(input,{issuer:identity.registry,purpose:'local-demo',reportId:'RP-1',revision:1});
    const printed=render(m,true);
    assert.ok(!printed.includes('暂定')&&printed.includes('测试网')&&printed.includes('RP-1'));
    assert.ok(m.protocol.rows.every(r=>printed.includes(r.id)));
    m.protocol.score.sample++;
    assert.throws(()=>inspect(m),/edition/);
    const pair=await demoPair(collection(input),{},async()=>Buffer.from('%PDF-fixture'));
    const result=await receive(pair.html,pair.pdf,pair.trust);
    assert.deepEqual(result.protocol,analyze(input));assert.deepEqual(result.scoring.agents,[]);
    assert.equal(result.signedFiles,'match');assert.equal(result.currentStatus,'unverified');
    await assert.rejects(receive(pair.html,pair.pdf,{...pair.trust,subject:'mismatch'}));
    await assert.rejects(receive(pair.html,Buffer.from('%PDF-altered'),pair.trust));
    await assert.rejects(receive(Buffer.concat([pair.html,Buffer.from(' ')]),pair.pdf,pair.trust));
  }
});

test('P16: API serves validated snapshots and rejects caller scores, untrusted sources, mixed and invalid queries',async()=>{
  const host='127.0.0.1:4836';
  const handle=createProtocolHandler({remember:()=>({previewToken:'abc'}),identity:async()=>identity});
  async function send(data,url='/api/protocol',origin='http://'+host){
    const req=Readable.from([JSON.stringify(data)]);
    Object.assign(req,{url,method:url.includes('identity')?'GET':'POST',headers:{host,origin,'content-type':'application/json'}});
    let status,body;
    await handle(req,{writeHead(n){status=n},end(s){body=JSON.parse(s)}});
    return {status,body};
  }
  for(const sample of samples){
    const {status,body}=await send({sample});
    assert.equal(status,200);assert.equal(body.previewToken,'abc');
  }
  assert.equal((await send({},'/api/identity?id=1')).body.owner,'0x9ce7082814bDA389F3ba548BDf2626006279569c');
  assert.equal((await send({},'/api/identity?id=1&id=2')).status,400);
  for(const extra of [{sample:'zzz'},{url:'test'},{score:99},{address:'test'},{hashes:[]},{id:'-1'}])
    assert.equal((await send({sample:'guardian',...extra})).status,400);
  assert.equal((await send({sample:'agent'},'/api/protocol','http://unrelated.invalid')).status,403);
});

test('P16: live full-history collection works before AND after JSON serialization',async()=>{
  const {readRillo}=await import('../scripts/protocol/hub.mjs');
  const s=await snapshot('agent'),r=s.records[2],src=JSON.parse(Buffer.from(s.evidence,'base64'));
  const b=src.blocks.find(b=>b.height===r.height);
  const header={height:String(r.height),chain_id:s.report.network,time:b.time,
    last_block_id:{hash:Buffer.from(b.parentHash,'hex').toString('base64')}};
  const request=async url=>{
    const u=new URL(url);
    if(u.pathname.endsWith('latest'))return Response.json({block:{header}});
    if(u.pathname.endsWith('/'+r.height))return Response.json({block:{header,data:{txs:[r.tx]}},
      block_id:{hash:Buffer.from(b.blockHash,'hex').toString('base64')}});
    const event=u.searchParams.get('events');
    const tx={height:header.height,txhash:r.txHash,timestamp:b.time,tx:{body:{messages:[r.message]}},code:0,
      logs:[{msg_index:0,events:r.events}]};
    const rows=/^(message.sender|tx.height|wasm.agent)=/.test(event)?[tx]:[];
    return Response.json({total:String(rows.length),tx_responses:rows});
  };
  const input=await readRillo(s.report.subject.value,request);
  const p=analyze(input);
  assert.deepEqual(p,analyze(JSON.parse(JSON.stringify(input))));
  assert.equal(p.outcomes.decided,1);
  assert.match(p.rows[0].authorization,/待核/);
});

test('P16: approved destination is separate from the proposed recipient, including when the contract refuses',async()=>{
  const input=await snapshot('guardian');
  const [paid,refused]=analyze(input).rows.map(r=>r.proof);
  assert.equal(paid.recipient,paid.approvedRecipient);
  assert.notEqual(refused.recipient,refused.approvedRecipient);
  const missing=structuredClone(input);
  missing.requests[0].receipt.logs.pop();
  assert.equal(analyze(missing).rows[0].result,'待核');
  const changed=input.requests[1].receipt.logs[1];
  changed.data='0x'+refused.recipient.slice(2).toLowerCase().padStart(64,'0')+changed.data.slice(66);
  assert.throws(()=>analyze(input),/Recipient mismatch/);
});

test('P16: report template script filters evidence, clears stale matches, and keeps scores intact',async()=>{
  const {runInNewContext}=await import('node:vm');
  // Isolated template unit test. No browser, navigation, network or supplied HTML execution.
  const {readFile}=await import('node:fs/promises');
  const script=await readFile(new URL('../scripts/delivery/protocol-view.js',import.meta.url),'utf8');
  function element(id){
    return {id,value:'',textContent:'',dataset:{},addEventListener(k,fn){this[k]=fn},
      setAttribute(k,v){this[k]=v},focus(){this.focused=true}};
  }
  for(const sample of ['guardian','agent']){
    const input=await snapshot(sample);
    const model=freezeProtocol(input,{issuer:identity.registry,purpose:'local-demo',reportId:'RP-1',revision:1});
    const html=render(model);
    const fields=Object.fromEntries([...html.matchAll(/ id="([-a-z]+)"/g)].map(([,id])=>[id,element(id)]));
    const tabs=[...html.matchAll(/data-tab="([a-z]+)"/g)].map(([,tab])=>Object.assign(fields['tab-'+tab],{dataset:{tab}}));
    const panels=tabs.map(t=>fields[t.dataset.tab]);
    fields['protocol-data'].textContent=html.match(/<script id="protocol-data" type="application\/json">(.+?)<\/script>/)[1];
    fields['display-rows'].textContent=html.match(/<script id="display-rows" type="application\/json">(.+?)<\/script>/)[1];
    const document={...element('document'),documentElement:{lang:'zh-CN'},getElementById:k=>fields[k],querySelectorAll:q=>q.includes('tab-rail')?tabs:panels};
    runInNewContext(script,{document});
    const {search,list,count,reset}=fields;
    tabs[0].keydown({key:'ArrowRight',preventDefault(){}});
    assert.equal(fields.timeline.hidden,false);
    fields['tab-ledger'].click();
    assert.equal(fields.ledger.hidden,false);
    fields.ledger.scrollIntoView=()=>{};
    document.click({target:{closest:()=>({getAttribute:()=>sample==='guardian'?'T02':'T11'})}});
    assert.equal(fields.ledger.hidden,false);
    assert.equal(search.value,sample==='guardian'?'T02':'T11');
    const rows=model.protocol.rows;
    const row=sample==='guardian'?rows[1]:rows[12];
    for(const term of [row.id,row.txHash,sample==='agent'?'T09':'T02',sample==='guardian'?row.proof.recipient:'额度已冻结']){
      search.value=term;search.input();
      assert.equal(count.textContent,'显示 1 / '+rows.length+' 条记录');
      assert.ok(list.innerHTML.includes(term==='T09'?'T09':row.id)&&list.innerHTML.includes('原始记录'));
    }
    search.value='unknown_no_match';search.input();
    assert.match(list.innerHTML,/没有匹配/);
    reset.click();
    assert.equal(count.textContent,'显示 '+rows.length+' / '+rows.length+' 条记录');
    if(sample==='guardian'){
      const filter=fields['filter-result'];filter.value='拒绝';filter.input();
      assert.equal(count.textContent,'显示 2 / 3 条记录');
      assert.ok(!list.innerHTML.includes('T01'));
    }
    assert.equal(model.protocol.score.points,sample==='guardian'?null:88.2);
  }
});
