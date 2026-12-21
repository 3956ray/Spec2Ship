import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {collectActivity} from '../scripts/collect-activity.mjs';
import {checkDates,discoverHistory} from '../scripts/activity-history.mjs';
import {matchMessage} from '../src/passport/window-activity.mjs';

const address='me1vzr3mwrkk5mmqc8m2vnchgsuy4ve4ykuyhtefz';
const recipient='me189fxtrqt9fmk2jlrtn9lshvjesw3xa6fcqlelw';
const time='2026-08-01T23:59:59.123456789Z';
const latest={block:{header:{chain_id:'me-chain',height:'100000',time:'2026-12-14T01:00:00Z'}}};
function field(n,x) {
  const bytes=Buffer.from(x), len=bytes.length;
  return Buffer.concat([Buffer.from([n*8+2,...(len<128?[len]:[128+len%128,Math.floor(len/128)])]),bytes]);
}
const join=(...args)=>Buffer.concat(args);
const coin=n=>({denom:'umec',amount:String(n)});
const account=(address,n)=>({address,coins:[coin(n)]});
const encode=({address,coins})=>join(field(1,address),field(2,join(field(1,'umec'),field(2,coins[0].amount))));
const type='/cosmos.bank.v1beta1.MsgMultiSend';
const message={'@type':type,inputs:[account(address,10)],outputs:[account(recipient,3),account(recipient,3),account('other',4)]};
const bytes=join(field(1,encode(message.inputs[0])),...message.outputs.map(x=>field(2,encode(x))));
const raw=field(1,field(1,join(field(1,type),field(2,bytes))));
const txhash=createHash('sha256').update(raw).digest('hex').toUpperCase();
const event=(type,key,value,n)=>({type,attributes:[{key,value},{key:'amount',value:n+'umec'}]});
const events=[event('coin_spent','spender',address,10),...message.outputs.flatMap(o=>[
  event('transfer','recipient',o.address,o.coins[0].amount),event('coin_received','receiver',o.address,o.coins[0].amount)])];
const input={address,message,raw:{type,bytes},code:0,messagesInTx:1,events};
test('batch outputs preserve repeats, isolate recipient value and require every receipt',()=>{
  assert.deepEqual(matchMessage(input).row.amounts,[coin(10)]);
  const row=matchMessage({...input,address:recipient}).row;
  assert.deepEqual(row.outputs.map(o=>o.outputIndex),[0,1]);
  assert.deepEqual(row.amounts,[coin(6)]);
  assert.equal(matchMessage({...input,address:'absent'}),null);
  assert.deepEqual(matchMessage({...input,code:1}).row.amounts,[]);
  assert.equal(matchMessage({...input,events:events.slice(0,-1)}).row.outcome,'unknown');
  const changed=structuredClone(message);
  changed.outputs[0].coins[0].amount='4';
  assert.throws(()=>matchMessage({...input,message:changed}),/differs/);
});

const tx={txhash,height:'88',timestamp:time,code:0,tx:{body:{messages:[message]}},logs:[{msg_index:0,events}]};
function replay(url) {
  const {pathname,searchParams:q}=new URL(url);
  if (pathname.endsWith('latest')) return Response.json(latest);
  if (pathname.endsWith('/88')) return Response.json({block_id:{hash:Buffer.alloc(32,7).toString('base64')},
    block:{header:{time,chain_id:'me-chain',height:'88',last_block_id:{hash:Buffer.alloc(32,6).toString('base64')}},
      data:{txs:[raw.toString('base64')]}}});
  return Response.json({total:'1',tx_responses:[tx]});
}
const options={node:'https://example.invalid',address,request:replay};
test('address alone scans historical indexes, deduplicates hits and verifies only candidate blocks',async()=>{
  const {report,evidence}=await collectActivity(options);
  const c=report.coverage;
  assert.equal(c.mode,'index');
  assert.equal(c.fromHeight,1);
  assert.equal(c.throughHeight,100000);
  assert.equal(c.blocksRead,1);
  assert.equal(c.matchedMessages,1);
  assert.equal(c.confirmedOutputs,3);
  assert.equal(c.partial,false);
  assert.equal(JSON.parse(evidence).discovery.indexes.length,7);
  assert.equal((await collectActivity({...options,fromDate:'2026-08-01',throughDate:'2026-08-01'})).report.activities.length,1);
  const empty=await collectActivity({...options,fromDate:'2026-08-02'});
  assert.equal(empty.report.coverage.blocksRead,0);
  assert.equal(empty.report.activities.length,0);
  assert.match(empty.report.limitations[0],/零命中/);
  assert.throws(()=>checkDates({throughDate:'2026-02-29'}));
  assert.throws(()=>checkDates({fromDate:'2026-08-02',throughDate:'2026-08-01'}));
});

test('paging must exhaust totals, surface gaps and never treat an index miss as a negative finding',async()=>{
  const next={...tx,txhash:'A'.repeat(64),height:'90'};
  const history=await discoverHistory(async route=>{
    if (route.endsWith('latest')) return {body:latest};
    const q=new URL(route,options.node).searchParams;
    const first=q.get('page')==='1';
    const duplicate=q.get('events').startsWith('message.sender');
    return {body:{total:'2',tx_responses:[first || duplicate ? tx:next]}};
  },address,{});
  assert.deepEqual([...history.byHeight.keys()],[88,90]);
  assert.equal(history.indexes.filter(i=>!i.complete).length,1);
  const gap=await collectActivity({...options,request:url=>url.includes('/88')?Response.json({},{status:404}):replay(url)});
  assert.equal(gap.report.coverage.partial,true);
  assert.deepEqual(gap.report.coverage.missingHeights,[88]);
  await assert.rejects(collectActivity({...options,request:url=>url.includes('latest')?replay(url):Response.json({}, {status:503})}),/No historical/);
});
test('event-only address cannot inherit the initiator role or a payment',async()=>{
  const result=await collectActivity({...options,address:'me1l970tl65mkkydn5l0pxvl3tfgwy2kmjdk90w2y',request:url=>{
    if (!url.includes('tx.height')) return replay(url);
    const copy=structuredClone(tx);
    copy.logs[0].events.push(event('other','ref','me1l970tl65mkkydn5l0pxvl3tfgwy2kmjdk90w2y',1));
    return Response.json({tx_responses:[copy]});
  }});
  const [row]=result.report.activities;
  assert.equal(row.outcome,'unknown');
  assert.equal(row.category,'unclassified');
  assert.deepEqual(row.amounts,[]);
});

test('a blank page total cannot certify an empty address history', async () => {
  await assert.rejects(discoverHistory(async route => ({body:route.endsWith('latest')
    ? latest : {total:'',tx_responses:[]}}), address, {}), /No historical index/);
});

test('browser rejects substituted batch outputs, missing outputs and incorrect settlement', async () => {
  const {readFile} = await import('node:fs/promises');
  const {runInNewContext} = await import('node:vm');
  const js = await readFile(new URL('../web/assets/activity.js', import.meta.url), 'utf8');
  const readReport = runInNewContext(js.slice(0, js.indexOf('  function activityRow(')) +
    'return readReport;})();', {crypto, TextEncoder});
  const {report, evidence} = await collectActivity({...options, address:recipient});
  const read = () => readReport({reportText:JSON.stringify(report),evidenceText:evidence.toString()});
  await read();
  const row = report.activities[0];
  row.amounts[0].amount = '7';
  await assert.rejects(read(), /合计/);
  row.amounts[0].amount = '6';
  row.outputs[0].outputIndex = 2;
  await assert.rejects(read(), /序号/);
  row.outputs = [];
  await assert.rejects(read(), /序号/);
});

test('block receipts use page numbers and offsets consistently across a busy block', async () => {
  const raws = Array.from({length:11}, (_, i) => join(raw,field(2,String(i))));
  const receipts = raws.map(bytes => ({...tx,txhash:createHash('sha256').update(bytes).digest('hex').toUpperCase()}));
  const pages = [];
  const request = async url => {
    const {pathname,searchParams:q} = new URL(url);
    if (pathname.endsWith('/88')) {
      const body = await replay(url).json();
      body.block.data.txs = raws.map(bytes => bytes.toString('base64'));
      return Response.json(body);
    }
    const page = Number(q.get('page')), limit = Number(q.get('limit'));
    pages.push([page, Number(q.get('pagination.offset'))]);
    return Response.json({tx_responses:receipts.slice((page-1)*limit,page*limit)});
  };
  const {report} = await collectActivity({...options,fromHeight:88,throughHeight:88,request});
  assert.deepEqual(pages,[[1,0],[2,10]]);
  assert.equal(report.coverage.matchedMessages,11);
});

test('a legacy transaction cannot hide readable records later on the same page', async () => {
  const request = url => {
    const q = new URL(url).searchParams;
    if (!q.has('events') || q.get('events').startsWith('tx.height=')) return replay(url);
    if (!q.get('events').startsWith('message.sender')) return Response.json({total:'0',tx_responses:[]});
    if (q.get('limit') !== '1' || q.get('page') === '2') {
      return Response.json({message:'unable to resolve type URL /legacy.Msg'}, {status:500});
    }
    const row = q.get('page') === '1' ? {...tx,height:'87',txhash:'A'.repeat(64),timestamp:'2026-07-31T01:20:00Z'} : tx;
    return Response.json({total:'3',tx_responses:[row]});
  };
  const {report,evidence} = await collectActivity({...options,request,fromDate:'2026-08-01'});
  const index = JSON.parse(evidence).discovery.indexes[0];
  assert.equal(index.unreadable[0].offset,1);
  assert.equal(index.pages.length,2);
  assert.equal(index.complete,false);
  assert.equal(report.coverage.partial,true);
  assert.deepEqual(report.coverage.gaps,['message.sender']);
  assert.equal(report.coverage.matchedMessages,1);
  assert.match(report.limitations.join(' '),/单条重试/);
});
