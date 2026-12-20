import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sample,verifyPair} from '../scripts/verify-pair.mjs';
import {compareNodes} from '../scripts/cross-check.mjs';
import {matchMessage} from '../src/passport/window-activity.mjs';

const html = readFileSync(new URL('../web/client/指定地址风险护照.html',import.meta.url));
const pdf = readFileSync(new URL('../web/client/指定地址风险护照.pdf',import.meta.url));

test('P9 pinned files do not imply current status and expire at the signed boundary',()=>{
  assert.equal(verifyPair(html,pdf,sample).currentStatus,'unverified');
  assert.equal(verifyPair(html,pdf,sample,1799583492).time,'expired');
  assert.equal(verifyPair(html,pdf,sample,0).time,'future');
  assert.equal(verifyPair(html,pdf,sample,1796991492).time,'within-window');
});
test('P9 wrong trust and modified output fail without executing the document',()=>{
  assert.throws(()=>verifyPair(Buffer.concat([html,Buffer.of(1)]),pdf,sample),/HTML digest/);
  assert.throws(()=>verifyPair(html,pdf.subarray(1),sample),/digest/);
  assert.throws(()=>verifyPair(html,pdf,{...sample,issuer:'0x'+'0'.repeat(40)}),/issuer/);
  for (const key of ['subject','purpose','network','id']) {
    assert.throws(()=>verifyPair(html,pdf,{...sample,[key]:'different'}),/scope/);
  }
});
const scope = {primary:'https://a.invalid',secondary:'https://b.invalid',fromHeight:1,throughHeight:1};
const fixture = () => ({
  report:{coverage:{partial:false,fromHeight:1,throughHeight:1},network:'test',subject:{value:'A'},activities:[],sources:[{sha256:'fixture'}]},
  evidence:JSON.stringify({blocks:[{height:1,blockHash:'test'}],matches:[]}),
});
test('P8 corroboration distinguishes unavailable, conflicting and matching replies',async()=>{
  await assert.rejects(compareNodes({...scope,secondary:scope.primary+'/rest'},fixture),/origins/);
  const ok = await compareNodes(scope,fixture);
  assert.equal(ok.status,'matched');
  assert.equal(ok.independence,'unverified');
  const missing = await compareNodes(scope,async ({node})=>{
    if(node===scope.secondary) throw Error('offline');
    return fixture();
  });
  assert.equal(missing.status,'unverified');
  const conflict = await compareNodes(scope,({node})=>{
    const r=fixture();
    if(node===scope.secondary) r.report.activities.push({action:'unexpected'});
    return r;
  });
  assert.equal(conflict.status,'conflict');
  assert.deepEqual(conflict.differences,['activities']);
});
const field = (n,s)=>Buffer.concat([Buffer.from([n*8+2,s.length]),Buffer.from(s)]);
const attrs = obj=>Object.entries(obj).map(([key,value])=>({key,value}));
function stake(type,bytes,message,event) {
  return {raw:{type,bytes},address:'B',message:{'@type':type,...message},events:[event],code:0,messagesInTx:1};
}
test('P8 fixed withdrawal requires the same deposit ID and account in the scoped event',()=>{
  const input=stake('/metaearth.wstaking.MsgWithdrawFixedDeposit',Buffer.concat([field(1,'B'),Buffer.of(16,172,2)]),
    {account:'B',id:'300'},{type:'fixed_withdraw',attributes:attrs({account:'B',id:'300'})});
  assert.equal(matchMessage(input).row.outcome,'confirmed');
  assert.deepEqual(matchMessage(input).row.amounts,[]);
  input.events[0].attributes=attrs({account:'B',id:'301'});
  assert.equal(matchMessage(input).row.outcome,'unknown');
  input.message.id='301';
  assert.throws(()=>matchMessage(input),/raw payload/);
});
test('P8 delegation checks event sender, coin amount and validator, without inferring a payment',()=>{
  const coin=Buffer.concat([field(1,'umec'),field(2,'15')]);
  const input=stake('/cosmos.staking.v1beta1.MsgDelegate',Buffer.concat([field(1,'B'),field(2,'V'),field(3,coin)]),
    {delegator_address:'B',validator_address:'V',amount:{denom:'umec',amount:'15'}},
    {type:'delegate',attributes:attrs({sender:'B',validator:'V',amount:'15umec'})});
  assert.equal(matchMessage(input).row.outcome,'confirmed');
  assert.equal(matchMessage({...input,code:5}).row.outcome,'failed');
  for(const change of [{sender:'C'},{validator:'Q'},{amount:'1umec'}]) {
    input.events[0].attributes=attrs({sender:'B',validator:'V',amount:'15umec',...change});
    assert.equal(matchMessage(input).row.outcome,'unknown');
  }
});
