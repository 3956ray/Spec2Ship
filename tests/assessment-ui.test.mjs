import {scoreAssessment} from '../src/passport/execution-score.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFile} from 'node:fs/promises';
import {example,exampleProof} from '../scripts/delivery/agent-example.mjs';
import {assess} from '../src/passport/assessment.mjs';

class Element {
  children=[];
  value='';
  dataset={};
  textContent='';
  scrollIntoView(){}
  setAttribute(k,v){this[k]=v}
  append(...children){this.children.push(...children)}
  prepend(...children){this.children.unshift(...children)}
  replaceChildren(...children){this.children=children}
  text(){return [this.textContent,...this.children.map(c=>c.text())].join(' ')}
}
const script=await readFile(new URL('../scripts/delivery/ledger.js',import.meta.url),'utf8');
async function load(proven,adjust){
  const item=example();
  const {proof,pins}=proven?await exampleProof(item,adjust):{};
  const assessment=assess(item.report,item.matches,proof,pins);
  const model={assessment,scoring:scoreAssessment(assessment),activity:item.report,evidence:item.evidence.toString('base64')};
  const ids='why-score score-links score-detail agent-score overview ledger assessment scope actor search category reset list pager count segment save assessment-save provenance exclusions basis group-list';
  const nodes=Object.fromEntries(ids.split(' ').map(id=>[id,new Element()]));
  const tabs=['overview','ledger','assessment','scope'].map(tab=>Object.assign(new Element(),{dataset:{tab}}));
  const document={createElement:()=>new Element(),getElementById:id=>nodes[id],
    querySelectorAll:k=>k==='[data-tab]'?tabs:[]};
  const window={};
  runInNewContext(script,{window,document,TextDecoder,atob});
  window.showPassport({data:Buffer.from(JSON.stringify(model)).toString('base64'),receipt:{message:{issuedAt:1,expiresAt:2}}});
  tabs[2].onclick();
  assert.equal(nodes.assessment.hidden,false);
  return nodes;
}

test('P12 the evidence drawer distinguishes expired scope, conflict and mismatch from missing proof',async()=>{
  for(const [adjust,expected] of [
    [g=>{g.revokedAt=100},'不在有效授权范围内'],
    [g=>{g.role='付款方'},'见证与操作不符'],
    [(g,p)=>p.grants.push({...g,agent:'second'}),'多份证明冲突']
  ]){
    const n=await load(true,adjust);
    n.search.value='T11';n.search.oninput();
    assert.ok(n.list.text().includes(expected));
    assert.doesNotMatch(n.list.text(),/无独立见证/);
  }
});

test('P12 Agent drill-down isolates one call and clearing a miss restores address scope',async()=>{
  const n=await load(true);
  assert.equal(n['group-list'].children.length,2);
  n.actor.value='*';n.actor.onchange();
  assert.match(n.basis.text(),/1 \/ 11/);
  assert.equal(n['group-list'].children.length,1);
  n['group-list'].children[0].onclick();
  assert.equal(n.ledger.hidden,false);
  assert.equal(n.list.children.length,1);
  assert.match(n.list.text(),/T11/);
  assert.match(n.list.text(),/Agent-07/);
  n.search.value='T01';n.search.oninput();
  assert.equal(n.list.children.length,0);
  n.reset.onclick();
  assert.equal(n.list.children.length,11);
  assert.equal(n.segment.hidden,true);
  n.actor.value='';n.actor.onchange();
  n.exclusions.children[0].onclick();
  assert.equal(n.list.children.length,9);
  assert.doesNotMatch(n.list.text(),/T11/);
});

test('P12 switching to missing Agent evidence leaves no stale active groups',async()=>{
  const n=await load(false);
  n.actor.value='*';n.actor.onchange();
  assert.match(n.basis.text(),/缺少符合条件的逐笔证明/);
  assert.doesNotMatch(n['group-list'].text(),/%/);
  n.exclusions.children[0].onclick();
  assert.equal(n.list.children.length,11);
});

test('P13 score explanation resets to address, drills to active hashes and isolates agent score',async()=>{
  const n=await load(true);
  n.actor.value='*';n.actor.onchange();
  assert.match(n['agent-score'].text(),/Agent-07.*成功 1 \/ 1/);
  assert.equal(n['score-detail'].hidden,true);
  n['why-score'].onclick();
  assert.equal(n['score-detail'].hidden,false);
  assert.equal(n['agent-score'].hidden,true);
  n['score-links'].children[0].onclick();
  assert.equal(n.list.children.length,2);
  assert.match(n.list.text(),/T10/);
  assert.match(n.list.text(),/T11/);
  const empty=await load(false);
  empty.actor.value='*';empty.actor.onchange();
  assert.match(empty['agent-score'].text(),/暂不评分/);
});
