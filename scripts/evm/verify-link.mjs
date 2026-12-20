import assert from 'node:assert/strict';
import { AbiCoder, ContractFactory, id, keccak256, randomBytes } from 'ethers';
import { compileContracts } from './compile.mjs';
import { withLocalNode } from './local-node.mjs';

const {abi,bytecode} = compileContracts().VoluntaryLink;
const coder = AbiCoder.defaultAbiCoder();
await withLocalNode(async provider => {
  const [issuer, holder, other] = await Promise.all([0,1,2].map(i=>provider.getSigner(i)));
  const contract = await new ContractFactory(abi,bytecode,issuer).deploy();
  const address = await contract.getAddress();
  const txs = [];
  async function record(action, submitted) {
    const receipt = await (await submitted).wait();
    assert.equal(receipt.status, 1);
    txs.push({action,hash:receipt.hash,gas:receipt.gasUsed.toString()});
  }
  await record('deploy',contract.deploymentTransaction());
  const expiry = (await provider.getBlock('latest')).timestamp + 3600;
  const actor = contract.connect(holder);
  const outsider = contract.connect(other);
  const commitment = (account,version) => keccak256(coder.encode(
    ['string','uint256','address','address','bytes32','bytes32'],
    ['rp-local-demo',31337,address,account,id('synthetic-report-'+version),randomBytes(32)]));
  const who = holder.address, first = commitment(who,1), second = commitment(who,2);
  const revert = error => error.code === 'CALL_EXCEPTION';
  await assert.rejects(outsider.propose.staticCall(who,0,first,expiry),revert);
  await record('offer',contract.propose(who,0,first,expiry));
  assert.equal(await contract.matches(who,1,first),false);
  await assert.rejects(outsider.accept.staticCall(0,first,expiry),revert);
  await assert.rejects(actor.accept.staticCall(0,second,expiry),revert);
  await record('claim',actor.accept(0,first,expiry));
  assert.equal(await outsider.matches(who,1,first),true);
  assert.equal(await outsider.matches(who,1,second),false);
  await assert.rejects(actor.accept.staticCall(0,first,expiry),revert);
  await record('offer-update',contract.propose(who,1,second,expiry));
  await record('accept-update',actor.accept(1,second,expiry));
  assert.equal(await outsider.matches(who,1,first),false);
  assert.equal(await outsider.matches(who,2,second),true);
  assert.equal((await contract.heads(who)).revision,2n);
  await assert.rejects(actor.revoke.staticCall(who,2),revert);
  const snap = await provider.send('evm_snapshot',[]);
  await provider.send('evm_setNextBlockTimestamp',[expiry]);
  await provider.send('evm_mine',[]);
  assert.equal(await outsider.matches(who,2,second),false);
  assert.equal(await provider.send('evm_revert',[snap]),true);
  assert.equal(await outsider.matches(who,2,second),true);
  await record('revoke',contract.revoke(who,2));
  assert.equal(await outsider.matches(who,2,second),false);
  await assert.rejects(contract.propose.staticCall(who,3,first,expiry),revert);
  console.log(JSON.stringify({mode:'local-synthetic',chainId:31337,address,txs,
    checks:'consent, wrong holder, substitution, replay, update, expiry, revocation passed',
    erc8498Conformance:'not-tested'},null,2));
});
