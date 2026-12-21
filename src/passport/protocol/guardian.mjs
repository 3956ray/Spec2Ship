import {getAddress,Transaction,TypedDataEncoder,verifyTypedData,ZeroAddress} from 'ethers';
import {application,evm,vault,check,idFor} from './config.mjs';
import {abi,types} from './vault.mjs';

const domain={name:'GuardianVault',version:'1',chainId:400,verifyingContract:vault};
const decisionLink=hash=>'https://guardian-verifier.abbasbhp787.workers.dev/verify/decisions/'+hash;
const reasons=['','金库冻结','授权已撤销','授权已到期','签发批次隔离','请求已过期','策略版本已更新',
  '资产不支持','收款人未启用','收款人版本不符','收款地址不符','付款金额为零','超过单笔限额','超过每日限额','余额不足'];
const order=(a,b)=>a.height-b.height||a.position-b.position;
function position({block:b,receipt:r}){
  const height=Number(b.number),position=Number(r.transactionIndex),txHash=r.transactionHash;
  check(Number.isSafeInteger(height)&&height>0&&Number.isSafeInteger(position)&&position>=0&&
    /^0x[0-9a-f]{64}$/.test(txHash)&&/^0x[0-9a-f]{64}$/.test(b.hash)&&b.transactions[position]===txHash&&
    b.number===r.blockNumber&&b.hash===r.blockHash&&['0x0','0x1'].includes(r.status),'Receipt block mismatch');
  const seen=new Set();
  for(const log of r.logs){
    check(!log.removed&&r.status==='0x1'&&log.blockNumber===b.number&&log.blockHash===b.hash&&
      log.transactionHash===txHash&&log.transactionIndex===r.transactionIndex&&!seen.has(log.logIndex),'Invalid event position');
    seen.add(log.logIndex);
  }
  return {height,position,txHash,time:new Date(Number(b.timestamp)*1000).toISOString()};
}

function payment(item){
  const at=position(item);
  const {tx,receipt,registry,mandate,block}=item;
  const {type,gas,input,v,r,s,nonce,maxFeePerGas,maxPriorityFeePerGas,to,value,chainId,accessList}=tx;
  check(Number(chainId)===400 && type==='0x2'&&getAddress(to)===vault&&
    ['blockNumber','blockHash','transactionIndex','from','to'].every(k=>tx[k]===receipt[k])&&tx.hash===at.txHash,
    'Unexpected vault, chain or receipt');
  const outer=Transaction.from({type:2,chainId,nonce,gasLimit:gas,data:input,maxFeePerGas,maxPriorityFeePerGas,
    to,value,accessList,signature:{v,r,s}});
  check(outer.hash===tx.hash&&outer.from===getAddress(tx.from),'Relay signature mismatch');
  const [intent,sig]=abi.decodeFunctionData('requestPayment',input);
  const signer=verifyTypedData(domain,types,intent,sig);
  const key=TypedDataEncoder.hash(domain,types,intent);
  check(signer===intent.agentSigner,'Intent signature mismatch');
  const m=abi.decodeFunctionResult('getMandate',mandate);
  check(abi.decodeFunctionResult('passportRegistry',registry)[0]===application&&m.owner!==ZeroAddress&&
    m.vault===vault&&m.signer===signer,'Mandate does not match signer or historical vault');
  const logs=receipt.logs.filter(l=>getAddress(l.address)===vault).map(l=>abi.parseLog(l));
  const contexts=logs.filter(l=>l?.name==='PaymentDecisionContext');
  const decision=contexts[0]?.args;
  check(contexts.length<=1&&(!decision||decision.requestHash===key&&decision.payeeId===intent.payeeId),
    'Decision context mismatch');
  const matches=logs.filter(l=>l&&['PaymentDenied','PaymentExecuted','PaymentHeld'].includes(l.name));
  check(matches.length<=1,'Ambiguous payment events');
  const event=matches[0],args=event?.args;
  if(event)check(args.requestHash===key,'Payment digest mismatch');
  const agentId=String(intent.agentId);
  let result='待核',detail='未查到明确付款结果';
  if(receipt.status==='0x0'){result='失败';detail='交易执行失败'}
  else if(event?.name==='PaymentExecuted'){
    check(args.amount===intent.amount&&args.payeeId===intent.payeeId&&args.payout===intent.proposedRecipient,'Payout differs from intent');
    if(decision){
      check(decision.payeeActive&&decision.payeeVersion===intent.payeeVersion&&decision.policyVersion===intent.policyVersion&&
        decision.recordedPayout===args.payout,'Payment conflicts with approved recipient');
      result='成功';detail='金库已执行付款，收款地址与金额均符合签名请求';
    }else detail='查到付款事件，缺少金库审批记录';
  }else if(event){
    check(args.agentId===intent.agentId,'Agent ID mismatch');
    if(event.name==='PaymentDenied'){
      check(args.reasonCode!==0n,'Invalid refusal');
      if(args.reasonCode===10n&&decision)check(decision.recordedPayout!==intent.proposedRecipient,
        'Recipient mismatch contradicts approved address');
      result='拒绝';detail=reasons[Number(args.reasonCode)]??'金库拒绝付款';
      if(args.reasonCode===10n&&decision)detail+='，申请地址与已核准收款人不同';
    }else{
      check(args.amount===intent.amount&&args.deadline===intent.deadline,'Held intent mismatch');
      detail='金库已挂起付款，需另查后续处理';
    }
  }
  const expired=m.expiresAt<=BigInt(block.timestamp);
  const state=m.revoked?'已撤销':expired?'已到期':'登记有效';
  check(!(event?.name==='PaymentDenied'&&args.reasonCode===2n&&!m.revoked),'Revocation contradicts historical mandate');
  return {...at,key,actor:signer,relay:outer.from,contract:vault,action:'请求付款',role:'付款请求签名方',
    result,detail,chain:receipt.status==='0x1'?'成功':'失败',authorization:'区块结束时'+state,url:decisionLink(tx.hash),
    proof:{digest:key,owner:m.owner,agentId,signer,relay:outer.from,vault,registry:application,
      recipient:intent.proposedRecipient,approvedRecipient:decision?.recordedPayout??null,
      approvedPayeeActive:decision?.payeeActive??null,amount:String(intent.amount),asset:intent.asset,nonce:String(intent.nonce),
      expiresAt:String(m.expiresAt),revoked:m.revoked,event:event?.name??null,reasonCode:Number(args?.reasonCode??0),
      blockHash:block.hash,transactionIndex:at.position}};
}

export function guardian(input){
  const {requests,history:h}=input;
  check(input.chainId===400&&input.origin===evm&&requests.length>0,'Wrong Guardian scope');
  const rows=requests.map(payment).sort(order);
  const {owner,agentId,signer}=rows[0].proof;
  const unique=new Set();
  for(const [i,row] of rows.entries()){
    check(row.actor===signer&&row.proof.owner===owner&&row.proof.agentId===agentId&&!unique.has(row.txHash),
      'Mixed or duplicate payment requests');
    unique.add(row.txHash);
    row.id=idFor(i);
  }
  const end=rows.at(-1);
  check(Number.isSafeInteger(h.from)&&h.from>0&&h.from<=rows[0].height&&(h.through===end.height||h.endEvent==='revocation'&&h.through>end.height)&&
    typeof h.available==='boolean','Invalid authorization window');
  const timeline=h.events.map(item=>{
    const at=position(item),rc=item.receipt;
    const log=rc.logs.find(l=>l.logIndex===item.index);
    check(at.height>=h.from&&at.height<=h.through&&rc.status==='0x1'&&log&&getAddress(log.address)===application,
      'Wrong mandate event scope');
    const event=abi.parseLog(log);
    check(event&&['AgentRegistered','AgentRevoked'].includes(event.name)&&String(event.args.agentId)===agentId,
      'Unexpected application event');
    const revoked=event.name==='AgentRevoked';
    if(!revoked)check(event.args.owner===owner&&event.args.vault===vault&&event.args.signer===signer,'Registration mismatch');
    return {...at,actor:getAddress(rc.from),url:null,action:revoked?'撤销付款授权':'登记付款授权',
      detail:'应用内编号 '+agentId+(revoked?' 的签名权限已撤销。':' 的授权签名地址已登记。'),revoked};
  }).sort(order);
  const registration=timeline.find(t=>!t.revoked),revocation=timeline.find(t=>t.revoked);
  check(timeline.length===Number(!!registration)+Number(!!revocation)&&(!registration||!revocation||order(registration,revocation)<0),
    'Ambiguous mandate history');
  for(const row of rows){
    const revokedBefore=revocation&&order(revocation,row)<0;
    check(!(registration&&order(registration,row)>0)&&(!revocation||row.proof.revoked===(revocation.height<=row.height))&&
      !(revokedBefore&&row.result==='成功'),'Historical authorization conflict');
    if(revokedBefore)row.authorization='请求前已撤销';
    else if(revocation&&row.height===revocation.height)row.authorization='同一区块稍后撤销';
  }
  if(!registration){
    const first=rows[0];
    timeline.push({height:first.height,position:first.position,time:first.time,action:'首次请求时的授权记录',
      actor:signer,txHash:first.txHash,url:first.url,detail:'历史金库与签名地址相符。'+first.authorization+'，未定位首次登记交易。'});
  }
  if(!revocation&&rows.some(r=>r.proof.revoked)){
    const first=rows.find(r=>r.proof.revoked);
    timeline.push({height:first.height,position:first.position,time:first.time,action:'已观察到撤销状态',
      actor:signer,txHash:first.txHash,url:first.url,detail:'仅确认该区块结束时已撤销，未定位原始撤销事件。'});
  }
  const cutoff=h.endEvent==='revocation'?revocation:end;
  check(cutoff?.height===h.through,'Invalid end event');
  const partial=!h.available||!registration||(!revocation&&rows.some(r=>r.proof.revoked));
  return {name:'ME Guardian',subject:signer,networkLabel:'ME EVM 测试网',scope:'指定的 '+rows.length+' 笔签名付款请求',
    throughHeight:cutoff.height,cutoff:cutoff.time,rows,timeline:timeline.sort(order),addressScore:null,partial,
    warnings:partial?['仅核验所选请求与区块末授权状态。授权变更记录可能不完整。']:[],
    identity:{role:'付款请求签名方',owner,signer,agentId,contract:vault,registry:application,
      label:'请求签名与历史金库授权相符。发交易的中继地址单独列示。编号来自 ME Guardian。'}};
}
