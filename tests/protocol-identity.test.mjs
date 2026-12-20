import test from 'node:test';
import assert from 'node:assert/strict';
import {ZeroAddress,toQuantity} from 'ethers';
import {agentId,identify,lookupIdentity,erc} from '../src/passport/protocol/identity.mjs';
import {analyze} from '../src/passport/protocol/index.mjs';
import {snapshot} from '../scripts/protocol/samples.mjs';
import fixture from '../fixtures/protocol/identity.json' with {type:'json'};

function chain(override={}){
  const tag=toQuantity(fixture.block);
  return async(method,params)=>{
    if(override[method])return override[method](params);
    if(method==='eth_chainId')return '0x1';
    if(method==='eth_blockNumber')return tag;
    if(method==='eth_getBlockByNumber'){assert.equal(params[0],tag);return {hash:fixture.blockHash,number:tag}}
    assert.equal(params[1],tag);
    if(method==='eth_getCode'){assert.equal(params[0],fixture.registry);return '0x6001'}
    assert.equal(method,'eth_call');
    assert.equal(params[0].to,fixture.registry);
    const call=erc.parseTransaction({data:params[0].data});
    assert.equal(String(call.args[0]),fixture.id);
    return call.name==='ownerOf'?fixture.ownerResult:fixture.walletResult;
  };
}

test('P14: independent public token read at a single chain, contract and block',async()=>{
  const p=await lookupIdentity(chain(),1,fixture.id),a=identify(p);
  assert.equal(a.owner,'0x9ce7082814bDA389F3ba548BDf2626006279569c');
  assert.equal(a.wallet,a.owner);
  assert.match(identify(p,a.owner).relation,/同址/);
  const cleared={...p,walletResult:erc.encodeFunctionResult('getAgentWallet',[ZeroAddress])};
  assert.equal(identify(cleared,a.owner).wallet,null);
  assert.throws(()=>identify({...p,ownerResult:cleared.walletResult}));
  assert.throws(()=>identify({...p,registry:a.owner}));
});

test('P14: no lookups on unpinned deployments, missing code, unstable block or invalid ID',async()=>{
  for(const id of ['-1','01',1,null,'1.0',(2n**256n).toString()])assert.throws(()=>agentId(id));
  await assert.rejects(lookupIdentity(chain(),400,'1'));
  await assert.rejects(lookupIdentity(chain(),8453,'1'));
  await assert.rejects(lookupIdentity(chain({eth_getCode:()=>'0x'}),1,'1'),/not deployed/);
  let height=0;
  await assert.rejects(lookupIdentity(chain({eth_getBlockByNumber:([number])=>({number,hash:String(++height)})}),1,'1'),/changed/);
});

test('P14: external payment identifiers never merge owner, relay, application or controller',async()=>{
  const raw=await snapshot('guardian'),p=analyze({...raw,external:fixture});
  assert.equal(p.identity.agentId,'2');
  assert.equal(p.identity.erc8004.agentId,'1');
  assert.notEqual(p.identity.registry,p.identity.erc8004.registry);
  assert.notEqual(p.identity.owner,p.identity.signer);
  assert.notEqual(p.subject,p.rows[0].relay);
  assert.ok(!('addressScore' in p));assert.equal(p.score.points,null);
  assert.deepEqual(p.score,analyze(raw).score);
  const r=analyze({...await snapshot('agent'),external:fixture});
  assert.equal(r.identity.signer,null);
  assert.equal(r.identity.agentId,null);
  assert.match(r.identity.erc8004.relation,/未确认/);
});
