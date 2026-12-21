import test from 'node:test';
import assert from 'node:assert/strict';
import {example,exampleProof} from '../scripts/delivery/agent-example.mjs';
import {assess} from '../src/passport/assessment.mjs';
import {demoPair,receive} from '../scripts/delivery/pair.mjs';
import {freeze,inspect} from '../scripts/delivery/freeze.mjs';
import {render} from '../scripts/delivery/report.mjs';

test('P12 shared address keeps all 11 actions, one witnessed call, no inherited staking or passive credit',async()=>{
  const item=example(),{proof,pins}=await exampleProof(item);
  const a=assess(item.report,item.matches,proof,pins);
  assert.equal(a.rows.length,11);
  assert.deepEqual(a.groups.map(g=>g.denominator),[1,1]);
  assert.equal(a.rows.filter(x=>x.kind==='passive').length,9);
  assert.equal(a.agents.length,1);
  assert.equal(a.agents[0].count,1);
  assert.equal(a.agents[0].groups[0].role,'调用方');
  assert.equal(a.rows[9].reason,'no-proof');
  assert.deepEqual(assess(item.report,item.matches).agents,[]);
});

test('P12 multiple outputs never inflate success rate, denominator excludes unknown',()=>{
  const {report:r,matches}=example();
  for(let i=0;i<3;i++)Object.assign(r.activities[i],{roles:['付款方'],outcome:['confirmed','failed','unknown'][i],
    action:'批量银行转账',messageType:matches[i].messageType='/cosmos.bank.v1beta1.MsgMultiSend',outputs:Array(300).fill({})});
  r.activities[9].outcome='unknown';
  const a=assess(r,matches);
  assert.deepEqual(a.groups.map(g=>[g.rate,g.unknown,g.denominator]),[[0.5,1,2],[null,1,0],[1,0,1]]);
  r.activities=r.activities.slice(3,9);
  assert.deepEqual(assess(r,matches.slice(3,9)).groups,[]);
});

test('P12 invalid trust pins, removed claim, other network and changed snapshot fail closed',async()=>{
  const item=example(),{proof,pins}=await exampleProof(item);
  const run=(p,t=pins)=>assess(item.report,item.matches,p,t);
  assert.throws(()=>run(proof,{}),/pins/);
  assert.throws(()=>run(proof,{...pins,authority:pins.witness}),/Independent/);
  assert.throws(()=>run({...proof,asOf:99}),/snapshot/);
  assert.throws(()=>run({...proof,evidenceSha256:'a'.repeat(64)}),/snapshot/);
  proof.grants[0].actions=[];
  assert.throws(()=>run(proof),/witness/);
  const other=await exampleProof(item,g=>{g.network='me-chain'});
  assert.throws(()=>run(other.proof,other.pins),/grant/);
});

test('P12 exact height, payload, role, duplicates, revoked height and partial scope',async()=>{
  for(const [change,reason] of [
    [g=>{g.start=101},'outside-grant'],[g=>{g.end=99},'outside-grant'],
    [g=>{g.revokedAt=100},'outside-grant'],[g=>{g.revokedAt=101},'attested'],
    [g=>{g.role='付款方'},'mismatch'],[g=>{g.actions[0].payloadSha256='0'.repeat(64)},'mismatch'],
    [g=>{g.actions[0].height=99},'mismatch'],
    [(g,p)=>p.grants.push({...g,agent:'second'}),'conflict'],
    [()=>{},'partial']
  ]){
    const item=example(),{proof,pins}=await exampleProof(item,change);
    item.report.coverage.partial=reason==='partial';
    const result=assess(item.report,item.matches,proof,pins);
    assert.equal(result.rows[10].reason,reason);
    assert.equal(result.agents.length,Number(reason==='attested'));
  }
});

test('P12 passive, event only, ambiguous and unconfirmed calls are never attributed',async()=>{
  const item=example(),{proof,pins}=await exampleProof(item);
  for(const [roles,category,outcome,reason] of [
    [['被调用合约'],'protocol','confirmed','passive'],[['收款方'],'funds','confirmed','passive'],
    [['调用方'],'unclassified','unknown','unresolved'],[['调用方'],'protocol','unknown','unknown'],
    [['调用方','签发方'],'protocol','confirmed','unresolved']]){
    Object.assign(item.report.activities[10],{roles,category,outcome});
    const a=assess(item.report,item.matches,proof,pins);
    assert.equal(a.rows[10].reason,reason);
    assert.deepEqual(a.agents,[]);
  }
});

test('P12 assessment and proof recomputed on receipt, edits rejected, synthetic cannot become pilot',async t=>{
  const item=example(),{proof,pins}=await exampleProof(item);
  const keys=['SPEC2SHIP_AUTHORITY','SPEC2SHIP_WITNESS'];
  for(const key of keys){
    const old=process.env[key];
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old});
  }
  process.env.SPEC2SHIP_AUTHORITY=pins.authority;
  process.env.SPEC2SHIP_WITNESS=pins.witness;
  const opts={agentProof:proof,issuer:pins.authority};
  await assert.rejects(freeze(item,{...opts,purpose:'pilot'}),/scope/);
  const model=await freeze(item,opts);
  assert.match(render(model,true),/独立见证 1 条操作/);
  assert.match(render(model),/合成演练/);
  model.assessment.rows[0].agent='forged';
  assert.throws(()=>inspect(model),/Assessment mismatch/);
  const pair=await demoPair(item,opts,async()=>Buffer.from('%PDF-test'));
  const check=()=>receive(pair.html,pair.pdf,pair.trust);
  assert.equal((await check()).assessment.agents[0].count,1);
  delete process.env.SPEC2SHIP_AUTHORITY;
  await assert.rejects(check(),/pins/);
});
