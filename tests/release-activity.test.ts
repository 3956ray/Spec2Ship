import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import test from 'node:test';

const { collectActivity } = await import(new URL('../scripts/collect-activity.mjs', import.meta.url).href);
const { createActivityHandler } = await import(new URL('../web/activity-api.mjs', import.meta.url).href);
const { matchMessage } = await import(new URL('../src/passport/window-activity.mjs', import.meta.url).href);
const address='me1vzr3mwrkk5mmqc8m2vnchgsuy4ve4ykuyhtefz';
const bank='/cosmos.bank.v1beta1.MsgSend';
const node='https://example.invalid';
const config={node,address,fromHeight:88,throughHeight:88};

function field(tag:number, value:string|Buffer) {
  const bytes=Buffer.from(value);
  const len=bytes.length;
  const size=len < 128 ? [len] : [128+(len % 128),Math.floor(len/128)];
  return Buffer.concat([Buffer.from([tag*8+2,...size]),bytes]);
}
function hash(bytes:Buffer) { return createHash('sha256').update(bytes).digest('hex'); }
const amount=[{denom:'umec',amount:'9007199254740993'}];
const coin=Buffer.concat([field(1,'umec'),field(2,'9007199254740993')]);
const bankPayload=Buffer.concat([field(1,address),field(2,address),field(3,coin)]);
const raw=field(1,field(1,Buffer.concat([field(1,bank),field(2,bankPayload)])));
const blockHash=Buffer.alloc(32,2).toString('base64');
const message={'@type':bank,from_address:address,to_address:address,amount};
function fixtures() {
  const block={block_id:{hash:blockHash},block:{header:{chain_id:'me-chain',height:'88',time:'2026-12-10T04:00:00Z',
    last_block_id:{hash:Buffer.alloc(32,1).toString('base64')}},data:{txs:[raw.toString('base64')]}}};
  const events=[{type:'transfer',attributes:[{key:'sender',value:address},{key:'recipient',value:address},{key:'amount',value:'9007199254740993umec'}]}];
  const receipt={height:'88',txhash:hash(raw).toUpperCase(),code:0,tx:{body:{messages:[structuredClone(message)]}},logs:[{msg_index:0,events}]};
  const request=async (url:string) => Response.json(url.includes('/blocks/') ? block : {tx_responses:[receipt]});
  return {block,receipt,request};
}

test('address window reconciles signed message bytes with its height, receipt and roles; self-pay counts once',async()=>{
  const {request}=fixtures();
  const {report,evidence}=await collectActivity({...config,request});
  assert.equal(report.coverage.matchedMessages,1);
  assert.deepEqual(report.activities[0].roles,['付款方','收款方']);
  assert.deepEqual(report.activities[0].amounts,amount);
  assert.equal(report.activities[0].outcome,'confirmed');
  assert.equal(report.sources[0].sha256,hash(evidence));
  assert.equal(JSON.parse(evidence).blocks[0].manifest[0].hash,hash(raw).toUpperCase());
});

test('missing logs and ambiguous transfers give unknown; a reverted transfer never records paid amounts',async()=>{
  const f=fixtures();
  f.receipt.logs=[];
  const collect=async()=> (await collectActivity({...config,request:f.request})).report.activities[0];
  assert.equal((await collect()).outcome,'unknown');
  const logs=fixtures().receipt.logs;
  logs[0]!.events.push(logs[0]!.events[0]!);
  f.receipt.logs=logs;
  assert.equal((await collect()).outcome,'unknown');
  f.receipt.code=8;
  const row=await collect();
  assert.equal(row.outcome,'failed');
  assert.deepEqual(row.amounts,[]);
});

test('incorrect hash, decoded amount, height or parent fails closed, including interrupted or oversized ranges',async()=>{
  const a=fixtures(); a.receipt.txhash='0'.repeat(64);
  await assert.rejects(collectActivity({...config,request:a.request}),/absent/);
  const b=fixtures(); b.receipt.tx.body.messages[0]!.amount[0]!.amount='1';
  await assert.rejects(collectActivity({...config,request:b.request}),/differs/);
  const c=fixtures(); c.receipt.height='90';
  await assert.rejects(collectActivity({...config,request:c.request}),/absent/);
  const d=fixtures(); d.block.block.data.txs=[];
  const request=async(url:string)=>{const block=structuredClone(d.block);block.block.header.height=url.split('/').at(-1)!;return Response.json(block);};
  await assert.rejects(collectActivity({...config,throughHeight:89,request}),/parent/);
  await assert.rejects(collectActivity({...config,throughHeight:118,request}),/range/);
  await assert.rejects(collectActivity({...config,request:async()=>Response.json({}, {status: 404})}),/404/);
});

test('other known roles require a scoped action event, unknown address fields stay unclassified',()=>{
  const actions=[
    ['/metaearth.kyc.MsgApprove','issuer','new_kyc','identity'],
    ['/metaearth.wstaking.MsgDoFixedDeposit','account','fixed_deposit','staking'],
    ['/metaearth.rollapp.MsgUpdateState','creator','state_update','protocol'],
  ] as const;
  for (const [type,role,event,category] of actions) {
    const input={address,raw:{type,bytes:field(1,address)},message:{'@type':type,[role]:address},code:0,messagesInTx:1};
    assert.equal(matchMessage({...input,events:[]}).row.outcome,'unknown');
    assert.equal(matchMessage({...input,events:[{type:event}]}).row.category,category);
    assert.equal(matchMessage({...input,events:[{type:event}]}).row.outcome,'confirmed');
  }
  const result=matchMessage({address,raw:{type:'unknown',bytes:field(1,address)},message:{'@type':'unknown',label:address},events:[],code:0,messagesInTx:1});
  assert.equal(result.row.category,'unclassified');
  assert.equal(result.row.outcome,'unknown');
});

test('activity endpoint publishes its limits, rejects invalid input, serves replayable pairs',async()=>{
  const f=fixtures();
  const handler=createActivityHandler({node,request:f.request});
  const call=async(method:string,body:unknown={})=>{
    const req=Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]),{method,headers:{host:'localhost:4188','content-type':'application/json'}});
    let code=0, json;
    const res=Object.assign(new EventEmitter(),{writeHead(status:number){code=status;},end(text:string){json=JSON.parse(text);}});
    await handler(req,res);
    return {code,json:json as unknown as {maxBlocks:number;reportText:string;evidenceText:string}};
  };
  assert.equal((await call('GET')).json.maxBlocks,30);
  assert.equal((await call('POST',{address,fromHeight:0,throughHeight:1})).code,400);
  assert.equal((await call('POST',{address,fromHeight:1,throughHeight:32})).code,400);
  const result=await call('POST',{address,fromHeight:88,throughHeight:88});
  assert.equal(result.code,200);
  assert.equal(JSON.parse(result.json.reportText).sources[0].sha256,hash(Buffer.from(result.json.evidenceText)));
});

test('a contract operator is credited only for the verified call; ambiguous nested executions stay unknown',()=>{
  const type='/cosmwasm.wasm.v1.MsgExecuteContract';
  const contract='me1qg5ega6dykkxc307y25pecuufrjkxkaggkkxh7nad0vhyhtuhw3shypfn4';
  const bytes=Buffer.concat([field(1,address),field(2,contract),field(3,'{}')]);
  const input={address,raw:{type,bytes},message:{'@type':type,sender:address,contract},code:0,messagesInTx:1};
  const e={type:'execute',attributes:[{key:'_contract_address',value:contract}]};
  const row=matchMessage({...input,events:[e]}).row;
  assert.deepEqual(row,{category:'protocol',action:'调用智能合约',roles:['调用方'],outcome:'confirmed',amounts:[]});
  assert.equal(matchMessage({...input,events:[e,e]}).row.outcome,'unknown');
  assert.throws(()=>matchMessage({...input,message:{...input.message,contract:address},events:[e]}),/differs/);
});
