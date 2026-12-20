import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,freezeProtocol} from '../src/passport/protocol/index.mjs';
import {aggregate,behaviorPolicy} from '../src/passport/protocol/behavior.mjs';
import {compareScenarios} from '../src/passport/protocol/scenarios.mjs';
import {lineHistory} from '../src/passport/protocol/rillo.mjs';
import {snapshot} from '../scripts/protocol/samples.mjs';
import {inspect} from '../scripts/delivery/freeze.mjs';
import {render} from '../scripts/delivery/report.mjs';

const options={reportId:'RP-BEHAVIOR',purpose:'local-demo',issuer:'0x0000000000000000000000000000000000000001',revision:1};
const dim=(p,k)=>p.score.dimensions.find(d=>d.key===k);
const compare=c=>[c.matched,c.total,c.allowed,c.blocked,c.falseAllow,c.falseDeny,c.wrongReason,c.unknown];
const attr=(s,i,k,v)=>{s.records[i].events.find(e=>e.type==='wasm').attributes.find(a=>a.key===k).value=v};

test('P17: independently reconstruct the address denominator, late settlements and the freeze',async()=>{
  const p=analyze(await snapshot('agent')),s=p.score;
  assert.deepEqual([s.version,s.points,s.grade,s.sample,s.weight,s.days],['rp-behavior/2',88.2,'B',15,85,2]);
  assert.deepEqual(s.dimensions.map(d=>[d.weight,d.good,d.total,d.points]),[[25,15,15,100],[30,7,7,100],[30,4,6,66.6],[15,0,0,null]]);
  assert.deepEqual(dim(p,'finance').adverse,['T11','T12']);
  assert.match(p.rows[2].review,/未匹配/);
  assert.ok(s.dimensions.every(d=>!d.ids.includes('T13')&&!d.ids.includes('T01')));
  assert.deepEqual([p.outcomes.total,p.outcomes.successes,p.outcomes.denied,p.outcomes.failed,p.outcomes.excluded],[17,15,1,0,1]);
  assert.deepEqual(compare(p.control),[1,1,0,1,0,0,0,0]);
  assert.match(s.formula,/Σ.*达标率.*权重.*Σ/);
  assert.doesNotMatch(s.formula,/4\/6|88\.2/);
});

test('P17: an ordinary contract failure counts, an unverified freeze is no confirmed scenario',async()=>{
  const s=await snapshot('agent');
  s.records[12].error='another error';
  const p=analyze(s);
  assert.equal(dim(p,'execution').total,16);
  assert.deepEqual(dim(p,'execution').adverse,['T13']);
  assert.equal(p.control.unknown,1);
  assert.equal(p.control.matched,0);
});

test('P17: no borrower performance inherited by administration or keeper, even after default and auto-repay',async()=>{
  for(const [name,n] of [['keeper',4],['rillo',7]]){
    const p=analyze(await snapshot(name));
    assert.deepEqual([p.score.grade,p.score.points,p.score.weight,p.score.sample],[null,null,25,n]);
    assert.deepEqual(dim(p,'finance').ids,[]);
    assert.equal(p.control.total,0);
  }
});

test('P17: closed status alone cannot substitute a matching payer, loan, balance, deadline and amount',async()=>{
  for(const [k,value] of [['on_time','true'],['did','123'],['paid','1'],['payer','other'],['loan_id','13']]){
    const s=await snapshot('agent');attr(s,10,k,value);
    const p=analyze(s);
    assert.equal(p.score.points,null,k);
    assert.ok(!dim(p,'finance').ids.includes('T11'));
  }
  const gap=await snapshot('agent');gap.context.index.complete=false;
  const incomplete=analyze(gap);
  assert.equal(incomplete.partial,true);
  assert.equal(incomplete.score.grade,null);
  assert.equal(dim(incomplete,'authorization').pending.length,7);
});

test('P17: revoked, expired or over-limit is distinct from missing history',()=>{
  const statuses=[], step=lineHistory('a',false,[],x=>statuses.push(x));
  const time=new Date(10000).toISOString();
  const e={agent:'a',owner:'b',cap:'9',did:'42',accept_by:'12'};
  const send=(command,action,actor,params,extra={},at=time)=>step({time:at,command,actor,params,event:{...e,action:'rillo/'+action,...extra}});
  const borrow=(principal,at)=>send('agent_borrow','agent_borrow','a',{}, {principal},at);
  borrow('4');
  send('open_agent_line','offer_agent_line','b',{agent:'a',cap:'9',expires_at:20});
  send('accept_agent_line','accept_agent_line','a',{did:'42'});
  borrow('9');borrow('10');borrow('9',new Date(20000).toISOString());
  send('revoke_agent_line','revoke_agent_line','b',{agent:'a'});
  borrow('4');
  assert.deepEqual(statuses,['valid','conflict','conflict','conflict']);
});

test('P17: selected Guardian requests, including submitted after revocation, award no address or Agent grade',async()=>{
  const input=await snapshot('guardian');input.requests.reverse();
  const m=freezeProtocol(input,options),p=m.protocol;
  assert.deepEqual(compare(p.control),[3,3,1,2,0,0,0,0]);
  assert.deepEqual([p.score.points,p.score.grade,p.score.summary,p.score.weight],[null,null,'3 / 3 符合',0]);
  assert.ok(p.score.dimensions.every(d=>d.points===null));
  assert.deepEqual(dim(p,'risk').ids,['T01','T02']);
  assert.equal(dim(p,'risk').good,1);
  assert.equal(dim(p,'authorization').good,2);
  assert.match(p.rows[2].review,/签名时间未知/);
  assert.deepEqual(m.scoring.agents,[]);
  const gap=analyze({...input,history:{...input.history,available:false}});
  assert.deepEqual(compare(gap.control),[0,0,0,0,0,0,0,3]);
});

test('P17: counterfactual universal approval, universal denial, wrong reason and unknown expectation',async()=>{
  // Exercise the comparison function only. Never treat synthetic decisions as valid raw receipts.
  const p=analyze(await snapshot('guardian'));
  const pay=r=>{r.result='成功';r.proof.event='PaymentExecuted';r.proof.reasonCode=0};
  const deny=(r,code)=>{r.result='拒绝';r.proof.event='PaymentDenied';r.proof.reasonCode=code};
  const check=edit=>{const next=structuredClone(p);edit(next.rows);return compare(compareScenarios(next,true))};
  assert.deepEqual(check(rows=>rows.forEach(pay)),[1,3,1,0,2,0,0,0]);
  assert.deepEqual(check(rows=>deny(rows[0],1)),[2,3,0,2,0,1,0,0]);
  assert.deepEqual(check(rows=>deny(rows[1],14)),[2,3,1,1,0,0,1,0]);
  for(const edit of [r=>r.txHash='unlisted',r=>r.proof.digest='other',r=>r.proof.approvedRecipient=null,r=>r.result='待核'])
    assert.deepEqual(check(rows=>edit(rows[1])),[2,2,1,1,0,0,0,1]);
});

test('P17: risk weight affects an eligible cohort. Exact boundaries, no overlap inflation or partial upgrades',()=>{
  const rows=Array.from({length:20},(_,id)=>({id,txHash:'h'+id,time:new Date(id*86400000).toISOString()}));
  const dims=Object.keys(behaviorPolicy.weights).map(key=>({key,good:20,total:20,ids:rows.map(r=>r.id),pending:[]}));
  const calculate=(data=dims,scope=rows,opts={})=>aggregate(data,scope,opts);
  assert.equal(calculate().sample,20);
  dims[3].good=0;
  assert.equal(calculate().points,85);
  for(const [good,grade] of [[19,'A'],[18,'B'],[16,'B'],[15,'C'],[14,'C'],[13,'D'],[12,'D'],[11,'F'],[0,'F']]){
    dims.forEach(d=>d.good=good);assert.equal(calculate().grade,grade);
  }
  for(const o of [{conflict:true},{partial:true},{selected:true}])assert.equal(calculate(dims,rows,o).points,null);
  assert.equal(calculate(dims,rows.map(r=>({...r,time:rows[0].time}))).grade,null);
  assert.equal(calculate(dims,rows.map(r=>({...r,txHash:'one'}))).grade,null);
  assert.equal(calculate(dims.slice(0,2)).grade,null);
  assert.equal(calculate(dims.map(d=>({...d,good:2,total:2}))).grade,null);
});

test('P17: new and historical edition types cannot be swapped. Scenarios, scores and weights are replayed',async()=>{
  for(const name of ['agent','guardian']){
    const m=freezeProtocol(await snapshot(name),options);
    assert.equal(m.format,'spec2ship/protocol-pair/2');
    assert.equal(m.ruleVersion,'rp-behavior/2');
    inspect(m);
    for(const mutate of [s=>s.format='spec2ship/protocol-pair/1',s=>s.protocol.score.points=99,
        s=>s.scoring.policy.weights.finance=100,s=>s.protocol.control.blocked++,s=>s.protocol.score.dimensions[2].ids.push('T999'),
        s=>s.protocol.rows[0].review='替换']){
      const copy=structuredClone(m);mutate(copy);
      assert.throws(()=>inspect(copy),/edition/);
    }
    for(const print of [true,false]){
      const html=render(m,print).replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
      const score=m.protocol.score;
      if(score.grade) assert.equal(score.summary,score.points+' / 100');
      assert.ok(html.includes(score.grade?score.points+'%':score.summary));
      assert.doesNotMatch(html,/暂定|协议执行分|地址执行分|33\.3\s*\/|93\.7\s*\//);
      if(name==='agent')assert.match(html,/T11[\s\S]*T12/);
      else assert.doesNotMatch(html,/\/\s*100\b/);
    }
  }
});
