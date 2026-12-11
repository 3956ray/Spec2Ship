import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Wallet, TypedDataEncoder } from 'ethers';
import { decodeCandyRefund } from '../src/passport/refund.ts';

const {domain,types,reviewPayment}=await import(new URL('../scripts/review-payment.mjs',import.meta.url).href);
const evidence=await readFile(new URL('../web/resources/release/evidence/refund.json',import.meta.url));
const source=JSON.parse(evidence.toString());
const action=decodeCandyRefund(source);
const height=source.tx.height;
const issuer=Wallet.createRandom(), witness=Wallet.createRandom();
const base={context:'synthetic',taskId:'local-demo-01',network:source.chainId,principal:'fictional treasury',
  payer:action.payer,operator:action.operator};

async function scenario({amount=action.amount,limit=action.amount,
  historyOverrides={},instructionOverrides={}}: {amount?:string;limit?:string;
    historyOverrides?:Record<string,unknown>;instructionOverrides?:Record<string,unknown>}={}) {
  const i={...base,recipient:action.recipient,asset:action.asset,amount,deadlineHeight:height+2,...instructionOverrides};
  const g={...base,recipient:action.recipient,asset:action.asset,limit,fromHeight:height-4,untilHeight:height+4};
  const h={...base,actionId:action.id,instructionHash:TypedDataEncoder.hash(domain,types.Instruction,i),
    grantHash:TypedDataEncoder.hash(domain,types.Grant,g),partiesRecord:'synthetic-ledger/party-control-1',
    acceptedAtHeight:height-2,acceptanceRecord:'synthetic-ledger/operator-acceptance-1',grantRecordedHeight:height-3,
    grantStateRecord:'synthetic-ledger/valid-grant-at-execution-1',grantActiveAtExecution:true,remainingAtExecution:limit,
    uniqueTaskMatch:true,disputed:false,...historyOverrides};
  const materials={
    instruction:{message:i,signature:await issuer.signTypedData(domain,types.Instruction,i)},
    grant:{message:g,signature:await issuer.signTypedData(domain,types.Grant,g)},
    history:{message:h,signature:await witness.signTypedData(domain,types.History,h)},
  };
  return {materials,evidence,issuer:issuer.address,witness:witness.address};
}

test('mainnet archive establishes settlement only; institution and independent archive can corroborate a synthetic task',async()=>{
  const actual=reviewPayment({evidence});
  assert.equal(actual.disposition,'needs_evidence');
  assert.equal(actual.provenance.paymentToTaskMatch,'unverified');
  assert.equal(actual.fulfillment,'pending');
  assert.equal(actual.settlement.amount,'100000000');
  assert.equal(actual.subject.value,action.operator);
  assert.notEqual(actual.subject.value,action.payer);
  const matched=reviewPayment(await scenario());
  assert.equal(matched.dataContext,'synthetic_materials_on_archived_payment');
  assert.equal(matched.disposition,'matched_within_grant');
  assert.equal(matched.provenance.paymentToTaskMatch,'unique_in_witness_records');
  assert.equal(matched.creditGrade,null);
});

test('compares instruction and authorization independently and retains discrepancies by field',async()=>{
  const deviation=reviewPayment(await scenario({amount:'90000000'}));
  assert.equal(deviation.authorization,'within_observed_grant');
  assert.equal(deviation.instructionChecks.amount,false);
  assert.equal(deviation.instructionResult,'deviation');
  assert.equal(deviation.disposition,'exception');
  const outside=reviewPayment(await scenario({limit:'90000000'}));
  assert.equal(outside.instructionResult,'matched');
  assert.equal(outside.authorization,'outside_observed_grant');
  assert.notEqual(outside.fulfillment,'completed_as_instructed');
  const different=reviewPayment(await scenario({instructionOverrides:{recipient:'other',deadlineHeight:height-1}}));
  assert.equal(different.instructionChecks.recipient,false);
  assert.equal(different.instructionChecks.byDeadline,false);
});

test('missing history, late or unknown acceptance and uncertain party control cannot establish fulfillment',async()=>{
  const valid=await scenario();
  assert.equal(reviewPayment({...valid,materials:{instruction:valid.materials.instruction,grant:valid.materials.grant}}).disposition,'needs_evidence');
  for(const missing of [{acceptedAtHeight:height},{acceptanceRecord:''},{partiesRecord:''},{uniqueTaskMatch:false},
    {grantStateRecord:''},{grantRecordedHeight:height}]) {
    const result=reviewPayment(await scenario({historyOverrides:missing}));
    assert.equal(result.fulfillment,'pending');
    assert.equal(result.disposition,'needs_evidence');
  }
  const disputed=reviewPayment(await scenario({historyOverrides:{disputed:true}}));
  assert.equal(disputed.disposition,'disputed');
  const missingGrant=reviewPayment({...valid,materials:{instruction:valid.materials.instruction,history:valid.materials.history}});
  assert.equal(missingGrant.authorization,'unknown');
  assert.equal(missingGrant.fulfillment,'pending');
  const inactive=reviewPayment(await scenario({historyOverrides:{grantActiveAtExecution:false}}));
  assert.equal(inactive.authorization,'outside_observed_grant');
});

test('rejects substituted material, witness impersonation and re-use with mismatched records',async()=>{
  const orig=await scenario();
  const wrong=await scenario({amount:'111'});
  assert.equal(reviewPayment({...orig,materials:{...orig.materials,instruction:wrong.materials.instruction}}).disposition,'disputed');
  assert.throws(()=>reviewPayment({...orig,witness:issuer.address}),/signature|distinct/);
  assert.throws(()=>reviewPayment({...orig,materials:{...orig.materials,instruction:{
    ...orig.materials.instruction,message:{...orig.materials.instruction.message,amount:'1'}}}}),/signature/);
  assert.throws(()=>reviewPayment({evidence:Buffer.concat([evidence,Buffer.from('\n')])}),/SHA-256/);
  const wrongRole=reviewPayment(await scenario({instructionOverrides:{operator:'someotheroperator'}}));
  assert.equal(wrongRole.disposition,'disputed');
  const wrongAction = reviewPayment(await scenario({historyOverrides: {actionId: action.id + '/other'}}));
  assert.equal(wrongAction.disposition, 'disputed');
  assert.equal(wrongAction.provenance.paymentToTaskMatch, 'unverified');
});

test('checks signed input field types before accepting the recovered signer', async () => {
  const inputs = await scenario();
  const { instruction } = inputs.materials;
  for (const override of [{ amount: 1 }, { amount: (2n ** 256n).toString() }, { deadlineHeight: '1' }]) {
    const materials = { instruction: { ...instruction, message: { ...instruction.message, ...override } } };
    assert.throws(() => reviewPayment({ ...inputs, materials }), /Invalid Instruction/);
  }
  assert.throws(() => reviewPayment({ ...inputs, materials: { instruction: null } }), /Malformed signed envelope/);
});
