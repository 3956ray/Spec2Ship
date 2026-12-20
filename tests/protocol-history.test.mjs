import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze} from '../src/passport/protocol/index.mjs';
import {lineHistory} from '../src/passport/protocol/rillo.mjs';
import {snapshot} from '../scripts/protocol/samples.mjs';

test('P15: reconstruct grants in block order, excluding third-party lifecycle events from borrower totals',async()=>{
  const s=await snapshot('agent');
  s.context.records.reverse();
  const p=analyze(s);
  assert.deepEqual(p.timeline.map(t=>t.height),[5779961,5779963,5780256,5788665,5788666]);
  assert.equal(p.rows.length,17);
  assert.equal(p.rows.filter(r=>r.authorization==='借款时授权有效').length,7);
  assert.equal(p.rows[12].authorization,'本笔授权待核');
  assert.ok(p.timeline.every(t=>t.url.includes(t.txHash)));
  s.context.records.pop();
  const incomplete=analyze(s);
  assert.equal(incomplete.partial,true);
  assert.ok(!incomplete.rows.some(r=>r.authorization==='借款时授权有效'));
});

test('P15: require acceptance by this borrower and owner, expire and revoke before reuse',()=>{
  const address='borrower',owner='grantor',time=new Date(10000).toISOString();
  const step=lineHistory(address,false,[]);
  const event={owner,agent:address,cap:'10',did:'123',accept_by:'11'};
  const offer={command:'open_agent_line',actor:owner,event:{...event,action:'rillo/offer_agent_line'},
    params:{agent:address,cap:'10',expires_at:20},time};
  const accept={command:'accept_agent_line',actor:address,event:{...event,action:'rillo/accept_agent_line'},params:{did:'123'},time};
  const use={command:'agent_borrow',actor:address,event:{...event,action:'rillo/agent_borrow',principal:'5'},time};
  const revoke={command:'revoke_agent_line',actor:owner,event:{...event,action:'rillo/revoke_agent_line'},params:{agent:address},time};
  step(offer);assert.match(step(use),/待核/);
  step(accept);assert.match(step(use),/有效/);
  assert.match(step({...use,event:{...use.event,owner:'other'}}),/待核/);
  assert.match(step({...use,time:new Date(20000).toISOString()}),/待核/);
  step(revoke);assert.match(step(use),/待核/);
  step(offer);assert.match(step(use),/待核/);
  step({...accept,time:new Date(12000).toISOString()});assert.match(step(use),/待核/);
});

test('P15: signed intent, historical registry, mandate signer and lifecycle transaction agree',async()=>{
  const s=await snapshot('guardian');
  s.requests.reverse();
  const p=analyze(s);
  assert.deepEqual(p.timeline.map(t=>t.height),[5686043,5769564]);
  assert.deepEqual(p.rows.map(r=>r.proof.revoked),[false,false,true]);
  assert.equal(p.rows[2].authorization,'请求前已撤销');
  const gap=analyze({...s,history:{...s.history,available:false,events:[]}});
  assert.equal(gap.partial,true);
  assert.match(gap.rows[2].authorization,/区块结束时/);
  assert.ok(!gap.rows[2].authorization.includes('请求前'));
  for(const mutate of [
    r=>r.tx.input=r.tx.input.slice(0,-2)+'01',
    r=>r.tx.chainId='0x1',
    r=>r.registry='0x'+'00'.repeat(32),
    r=>r.receipt.from=r.tx.to,
    r=>r.mandate=s.requests[2].mandate,
    r=>r.receipt.logs[0].topics[1]='0x'+'55'.repeat(32),
    r=>r.receipt.logs[0].removed=true]){
      const bad=structuredClone(s);mutate(bad.requests[0]);assert.throws(()=>analyze(bad));
    }
  const bad=structuredClone(s);bad.history.events[0].receipt.blockHash='0x123';assert.throws(()=>analyze(bad));
});
