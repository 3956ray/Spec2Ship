import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreAssessment} from '../src/passport/execution-score.mjs';
import {example} from '../scripts/delivery/agent-example.mjs';
import {freeze,inspect} from '../scripts/delivery/freeze.mjs';
import {render} from '../scripts/delivery/report.mjs';
import {scorePreview} from '../web/activity-api.mjs';

const rows=(n,k)=>Array.from({length:n},(_,i)=>({kind:'active',id:i+'/0',outcome:i<k?'confirmed':'failed'}));
const result=(n,k)=>scoreAssessment({rows:rows(n,k)}).address;
test('P13 exact thresholds, no rounded promotion or premature grade',()=>{
  for(const [n,k,grade,points] of [[0,0,null,null],[1,1,null,100],[9,9,null,100],[10,0,'C',0],
    [10,8,'B',80],[20,19,'A',95],[20,15,'C',75],[999,949,'B',94.9],[999,799,'C',79.9]]){
    const s=result(n,k);
    assert.equal(s.points,points);
    assert.equal(s.grade,grade);
  }
});
test('P13 transaction dedup, no passive credit, pending conflict, scoped Agent result',()=>{
  const list=rows(16,16);
  list[0].agent='x';
  list.push(...Array.from({length:300},(_,i)=>({...list[0],id:'0/'+(i+1)})));
  list.push({id:'16/0',kind:'passive',outcome:'confirmed'},
    {id:'17/0',kind:'active',outcome:'failed'},{id:'17/1',kind:'active',outcome:'confirmed'});
  const s=scoreAssessment({rows:list});
  assert.equal(s.address.total,16);
  assert.equal(s.address.status,'observed');
  assert.deepEqual(s.address.flags,['主动交易待核']);
  assert.deepEqual(s.address.transactions.pending,['17']);
  assert.equal(s.agents[0].total,1);
  assert.equal(s.agents[0].grade,null);
  for(const [k,grade] of [[10,'A'],[8,'B'],[7,'C']]){
    const {address}=scoreAssessment({rows:rows(10,k),partial:true});
    assert.equal(address.label,grade+' 级');
    assert.deepEqual(address.flags,['覆盖有缺口']);
  }
  assert.equal(scoreAssessment({rows:[list.at(-3)]}).address.points,null);
});
test('P13 workbench, HTML and PDF agree, signed model recomputes, v2 still readable',async()=>{
  const item=example();
  const model=await freeze(item,{issuer:'demo'});
  const s=model.scoring.address;
  assert.equal(scorePreview(item).points,s.points);
  assert.equal(s.total,2);
  for(const print of [true,false]){
    const out=render(model,print);
    if(print){
      assert.match(out,/合成演练数据，无对应链上交易/);
      assert.doesNotMatch(out,/测试网记录请按哈希回查/);
      assert.doesNotMatch(out,/rp-execution|rp-assessment|SHA-256|message\.sender|不可读位置|索引缺口/);
      assert.doesNotMatch(out,/Agent 归因/);
    }
    assert.match(out,/地址执行分/);
    assert.doesNotMatch(out,/暂定/);
    assert.match(out,/成功 2 笔 ÷ 已判定 2 笔/);
    assert.match(out,/样本不足，暂不评级/);
  }
  s.points=25;
  assert.throws(()=>inspect(model),/score mismatch/);
  delete model.scoring;
  assert.throws(()=>inspect(model),/score mismatch/);
  model.format='spec2ship/activity-pair/2';
  assert.doesNotThrow(()=>inspect(model));
});
