import {getAddress,toBeHex,toQuantity} from 'ethers';
import {provider} from './rpc.mjs';
import {abi} from '../../src/passport/protocol/vault.mjs';
import {evm,application,payments,vault,check} from '../../src/passport/protocol/config.mjs';

export async function readGuardian(hashes=payments,rpc=provider(evm),revokedAt=0){
  check(hashes.length>0 && hashes.length<=100 && hashes.every(h=>/^0x[0-9a-f]{64}$/.test(h)) &&
    new Set(hashes).size===hashes.length,'Invalid transaction selection');
  check(Number(await rpc('eth_chainId'))===400,'Unexpected Guardian network');
  const header=async tag=>{
    const {hash,number,timestamp,transactions}=await rpc('eth_getBlockByNumber',[tag,false]);
    check(number===tag,'Wrong Guardian height');
    return {hash,number,timestamp,transactions};
  };
  const requests=[];
  for(const hash of hashes){
    const tx=await rpc('eth_getTransactionByHash',[hash]);
    check(tx.hash===hash && getAddress(tx.to)===vault,'Wrong vault');
    const receipt=await rpc('eth_getTransactionReceipt',[hash]);
    const tag=tx.blockNumber,block=await header(tag);
    const call=(to,name,args)=>rpc('eth_call',[{to,data:abi.encodeFunctionData(name,args)},tag]);
    const registry=await call(vault,'passportRegistry',[]);
    check(abi.decodeFunctionResult('passportRegistry',registry)[0]===application,'Unrecognized historical registry');
    const [intent]=abi.decodeFunctionData('requestPayment',tx.input);
    const mandate=await call(application,'getMandate',[intent.agentId]);
    check((await header(tag)).hash===block.hash,'Guardian block changed');
    requests.push({tx,receipt,block,registry,mandate});
  }
  const through=Math.max(revokedAt,...requests.map(r=>Number(r.block.number)));
  const [intent]=abi.decodeFunctionData('requestPayment',requests[0].tx.input);
  // Mandate IDs are immutable and revocation is terminal in this deployment.
  // Locate each transition by historical state, then require its indexed receipt.
  const history={from:1,through,events:[],available:false};
  const states=new Map(requests.map(r=>[Number(r.block.number),r.mandate]));
  const state=async height=>{
    if(!states.has(height)){
      const data=abi.encodeFunctionData('getMandate',[intent.agentId]);
      states.set(height,await rpc('eth_call',[{to:application,data},toQuantity(height)]));
    }
    const bytes=states.get(height);
    return bytes==='0x'||BigInt(bytes)===0n?0:abi.decodeFunctionResult('getMandate',bytes).revoked?2:1;
  };
  try{
    const last=await state(through);
    for(let phase=1;phase<=last;phase++){
      let lo=phase===1?0:Number(history.events[0].block.number)-1,hi=through;
      while(hi-lo>1){
        const mid=Math.floor((lo+hi)/2);
        if(await state(mid)>=phase)hi=mid;
        else lo=mid;
      }
      const topics=[abi.getEvent(phase===1?'AgentRegistered':'AgentRevoked').topicHash,toBeHex(intent.agentId,32)];
      const tag=toQuantity(hi);
      const logs=await rpc('eth_getLogs',[{address:application,fromBlock:tag,toBlock:tag,topics}]);
      check(logs.length===1&&logs[0].blockNumber===tag,'Missing mandate transition');
      const receipt=await rpc('eth_getTransactionReceipt',[logs[0].transactionHash]);
      history.events.push({block:await header(tag),receipt,index:logs[0].logIndex});
    }
    history.available=last>0;
  }catch{
    // Retain verifiable lifecycle events even if archive access was interrupted.
    history.available=false;
  }
  if(revokedAt){
    check(history.available&&history.events.some(e=>Number(e.block.number)===revokedAt),'Missing revocation receipt')
    if(requests.every(r=>Number(r.block.number)<revokedAt))history.endEvent='revocation'
  }
  return {kind:'guardian',chainId:400,origin:evm,requests,history};
}
