import {Wallet} from 'ethers';
import {join,resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {grantText,witnessText} from '../../src/passport/assessment.mjs';
import {digest} from './freeze.mjs';
import {demoPair,basename} from './pair.mjs';

export function example(){
  const network='mechain_400-1',address='me1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsdk92';
  const time='2026-12-14T00:00:00Z';
  const activities=Array.from({length:11},(_,i)=>{
    const [category,action,role,messageType]=i<9?['funds','原生银行转账','收款方','/cosmos.bank.v1beta1.MsgSend']:
      i===9?['staking','委托质押','委托质押账户','/cosmos.staking.v1beta1.MsgDelegate']:
      ['protocol','调用智能合约','调用方','/cosmwasm.wasm.v1.MsgExecuteContract'];
    return {height:100,txHash:digest('simulation-'+i).toUpperCase(),messageIndex:0,messageType,
      category,action,roles:[role],outcome:'confirmed',amounts:i<9?[{denom:'umec',amount:'1'}]:[]};
  });
  const matches=activities.map(({height,txHash,messageIndex,messageType})=>({height,txHash,messageIndex,messageType,
    payloadSha256:digest('example-'+txHash),code:0,synthetic:true}));
  const coverage={mode:'blocks',fromHeight:100,throughHeight:100,blocksRead:1,matchedTransactions:11,
    matchedMessages:11,transactionsRead:11,messagesRead:11,confirmedOutputs:9,partial:false,gaps:[],unresolved:[],missingHeights:[]};
  const evidence=Buffer.from(JSON.stringify({network,address,sourceOrigin:'合成演练 · 未连接节点',coverage,
    blocks:[{height:100,time}],matches}));
  const report={synthetic:true,subject:{kind:'address',value:address},network,throughHeight:100,
    ruleVersion:'simulation/1',coverage,activities,sources:[{sha256:digest(evidence)}],cutoffTime:time};
  return {report,evidence,matches};
}

export async function exampleProof(item,change=()=>{}){
  const authority=Wallet.createRandom(),witness=Wallet.createRandom();
  const {report:r,matches}=item;
  const {height,txHash,messageIndex,payloadSha256,messageType}=matches[10];
  const proof={asOf:r.throughHeight,evidenceSha256:r.sources[0].sha256,grants:[
    {network:r.network,address:r.subject.value,agent:'Agent-07',messageType,role:'调用方',start:90,end:110,
      revokedAt:null,actions:[{height,txHash,messageIndex,payloadSha256}]}]};
  change(proof.grants[0],proof);
  for(const g of proof.grants)g.signature=await authority.signMessage(grantText(g));
  proof.signature=await witness.signMessage(witnessText(proof));
  return {proof,pins:{authority:authority.address,witness:witness.address}};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  if(!process.argv[2])throw Error('Provide a new example directory');
  const dir=process.argv[2],item=example(),{proof,pins}=await exampleProof(item);
  process.env.SPEC2SHIP_AUTHORITY=pins.authority;
  process.env.SPEC2SHIP_WITNESS=pins.witness;
  const pair=await demoPair(item,{agentProof:proof});
  const client=join(dir,'客户交付');
  await mkdir(dir,{mode:0o700});
  await mkdir(client);
  for(const [name,data] of Object.entries({trust:pair.trust,proof,pins}))
    await writeFile(join(dir,name+'.json'),JSON.stringify(data,null,2));
  for(const ext of ['html','pdf'])await writeFile(join(client,basename+'.'+ext),pair[ext]);
  console.log('Synthetic example only',dir,pins);
}
