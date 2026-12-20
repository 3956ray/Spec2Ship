import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {Wallet} from 'ethers';
import {digest,freeze,inspect,corroborate} from '../scripts/delivery/freeze.mjs';
import {approve,issue,demoPair,receive,restore} from '../scripts/delivery/pair.mjs';
import {publish} from '../src/issuance/registry.ts';
import {render} from '../scripts/delivery/report.mjs';
import {checkpoint} from '../scripts/delivery/checkpoint.mjs';
import {createPreview} from '../web/delivery-api.mjs';

const address='me1vzr3mwrkk5mmqc8m2vnchgsuy4ve4ykuyhtefz';
const node='https://primary.invalid',network='me-chain',time='2026-12-14T00:00:00Z';
const pdf=Buffer.from('%PDF-unit-test');
async function temp(t){
  const path=await mkdtemp(join(tmpdir(),'rp-s1-'));
  t.after(()=>rm(path,{force:true,recursive:true}));
  return path;
}
function fixture(partial=false){
  const coverage={mode:partial?'index':'blocks',fromHeight:1,throughHeight:1,blocksRead:1,fromDate:undefined,
    matchedTransactions:0,matchedMessages:0,transactionsRead:0,messagesRead:0,confirmedOutputs:0,partial,
    gaps:partial?['selector-0']:[],unresolved:[],missingHeights:[]};
  const discovery=partial?{snapshot:{network,height:1},indexes:Array.from({length:7},(_,i)=>({
    key:'selector-'+i,complete:i!==0,pages:[],unreadable:i?[]:[{offset:1}]}))}:null;
  const evidence=Buffer.from(JSON.stringify({network,sourceOrigin:node,address,coverage,discovery,
    blocks:[{height:1,blockHash:'hash',time,manifest:[]}],matches:[]}));
  const report={subject:{kind:'address',value:address},network,throughHeight:1,ruleVersion:'1',coverage,activities:[],
    sources:[{sha256:digest(evidence)}],cutoffTime:time};
  return {report,evidence};
}
test('P11 frozen JSON omits absent dates and keeps partial warnings in both files',async()=>{
  const item=fixture(true);
  const model=await freeze(item,{issuer:Wallet.createRandom().address});
  assert.deepEqual(model.activity,JSON.parse(JSON.stringify(item.report)));
  for(const print of [true,false]){
    const output=render(model,print);
    assert.ok(output.indexOf('部分结果')<output.indexOf('已查到交易'));
    assert.match(output,/零命中不能证明/);
    if(print){
      assert.doesNotMatch(output,/不可读位置|索引缺口|SHA-256|https?:\/\/|message\.sender/);
    }else{
      assert.match(output,/技术核验详情/);
      assert.match(output,/不可读位置 1/);
    }
  }
  model.activity.coverage.throughHeight++;
  assert.throws(()=>inspect(model),/scope/);
});
test('P11 checks the frozen primary directly and refuses a changed block or equal origin',async()=>{
  const {report,evidence}=fixture();
  const src=JSON.parse(evidence);
  await assert.rejects(corroborate(report,src,node),/origins/);
  const other='https://other.invalid';
  assert.equal((await corroborate(report,src,other,fixture.bind(null,false))).status,'matched-blocks');
  src.blocks[0].blockHash='changed';
  await assert.rejects(corroborate(report,src,other,fixture.bind(null,false)),/conflict/);
});
test('P11 whole HTML, PDF, subject and receipt pins are required',async()=>{
  const {html,trust}=await demoPair(fixture(),{},async()=>pdf);
  assert.equal((await receive(html,pdf,trust)).currentStatus,'unverified');
  await assert.rejects(receive(Buffer.concat([html,Buffer.of(1)]),pdf,trust),/HTML/);
  await assert.rejects(receive(html,pdf.subarray(1),trust),/digest/);
  await assert.rejects(receive(html,pdf,{...trust,subject:'wrong'}),/scope/);
  await assert.rejects(receive(html,pdf,{...trust,revision:7}),/edition/);
});
test('P11 two roles, approved bytes, correction, stale rejection and revocation',async t=>{
  const registry=await temp(t),issuer=Wallet.createRandom(),reviewer=Wallet.createRandom();
  const m=await freeze(fixture(true),{purpose:'pilot',issuer:issuer.address});
  const ref='acceptance-reference';
  await assert.rejects(approve(m,pdf,issuer,ref),/Separate/);
  await assert.rejects(approve(m,pdf,reviewer,''),/reference/);
  const a=await approve(m,pdf,reviewer,ref);
  const release=(m,p,a)=>issue(m,p,a,reviewer.address,issuer,registry);
  await assert.rejects(release(m,Buffer.from('%PDF-substitution'),a),/mismatch/);
  await assert.rejects(release({...m,reason:'modified'},pdf,a),/mismatch/);
  const one=await release(m,pdf,a);
  const state=pair=>receive(pair.html,pair.pdf,pair.trust,registry);
  assert.equal((await state(one)).currentStatus,'active');
  const replay=await restore(join(registry,m.reportId,'1'),issuer.address);
  assert.deepEqual(replay.trust,one.trust);
  const two={...m,revision:2,reason:'correct observation'};
  const next=await release(two,pdf,await approve(two,pdf,reviewer,ref));
  assert.equal((await state(one)).currentStatus,'superseded');
  assert.equal((await state(one)).decision,'reject-current-use');
  await publish({registry,reportId:m.reportId,signer:issuer,action:'revoke',expectedRevision:2,purpose:'pilot',reason:'withdrawn'});
  assert.equal((await state(next)).currentStatus,'revoked');
});
test('P11 checkpoint resumes only pinned heights and rechecks snapshot',async t=>{
  const dir=await temp(t);
  const scope={node,address};
  let hash='A',calls=0;
  const request=async()=>{calls++;return Response.json({block_id:{hash},block:{header:{chain_id:network,height:'88',time}}})};
  const route=node+'/cosmos/base/tendermint/v1beta1/blocks/88';
  await (await checkpoint(dir,scope,request))(route);
  await (await checkpoint(dir,scope,request))(route);
  assert.equal(calls,3);
  hash='B';
  await assert.rejects(checkpoint(dir,scope,request),/Snapshot changed/);
});
test('P11 server issues only the last snapshot and refuses stale tokens or foreign origins',async()=>{
  let n=0,now=0;
  const service=createPreview(async()=>{n++;return {html:Buffer.of(1),pdf,trust:{}}},()=>now);
  const token=()=>service.remember(fixture()).previewToken;
  async function post(key,origin='http://localhost'){
    const req=Object.assign(Readable.from([JSON.stringify({token:key})]),{method:'POST',headers:{host:'localhost',origin,'content-type':'application/json'}});
    let code;await service.handle(req,{writeHead:c=>{code=c},end:()=>{}});return code;
  }
  const old=token(),current=token();
  assert.equal(await post(old),410);
  assert.equal(await post(current,'https://other.invalid'),403);
  assert.equal(await post(current),200);
  assert.equal(await post(current),200);
  assert.equal(n,1);
  now=600001;assert.equal(await post(current),410);
});

// Exercise our own inline ledger with a minimal DOM double. Never execute supplied customer HTML.
test('P11 a large batch is searchable by original slot and address and clears stale hits',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {runInNewContext}=await import('node:vm');
  class E{
   constructor(tag){this.tag=tag;this.value='';this.textContent='';this.kids=[];this.dataset={}}
   setAttribute(k,v){this[k]=v}
   addEventListener(k,f){this[k]=f}
   append(...kids){this.kids.push(...kids)}
   prepend(...kids){this.kids.unshift(...kids)}
   replaceChildren(...kids){this.kids=kids}
   all(){return [this,...this.kids.flatMap(c=>c.all())]}
   flat(){return this.all().map(x=>x.textContent).join(' ')}
  }
  const elements=Object.fromEntries(['search','category','save','scope','provenance','reset','list','count','pager'].map(k=>[k,new E()]));
  const document={getElementById:id=>elements[id],createElement:tag=>new E(tag),querySelectorAll:()=>[]};
  const window={};
  runInNewContext(await readFile(new URL('../scripts/delivery/ledger.js',import.meta.url),'utf8'),{document,window,atob,TextDecoder});
  const outputs=Array.from({length:10000},(_,outputIndex)=>({outputIndex,address:'recipient-'+outputIndex,coins:[{amount:'1',denom:'umec'}]}));
  const b64=data=>Buffer.from(JSON.stringify(data)).toString('base64');
  const evidence=b64({blocks:[{height:1,time}],matches:[{code:0,inputs:[{address}]}]});
  const activities=[{height:1,messageIndex:0,roles:['付款方'],action:'批量银行转账',category:'funds',outcome:'confirmed',
    txHash:'AB'.repeat(32),messageType:'MsgMultiSend',amounts:[{amount:'10000',denom:'umec'}],outputs}];
  window.showPassport({data:b64({evidence,activity:{activities,network}}),receipt:{message:{issuedAt:1,expiresAt:2}}});
  const {search,list}=elements;
  assert.match(list.flat(),/1 \/ 200/);
  list.all().find(n=>n.textContent==='下一页').onclick();
  assert.match(list.flat(),/2 \/ 200/);
  const find=q=>{search.value=q;search.oninput()};
  find('#9999');assert.match(list.flat(),/recipient-9999/);
  find('recipient-9999');assert.match(list.flat(),/#9999/);
  find('absent');assert.equal(list.kids.length,0);
  elements.reset.onclick();assert.equal(list.kids.length,1);
});
