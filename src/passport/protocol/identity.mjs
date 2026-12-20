import {Interface,getAddress,ZeroAddress,keccak256} from 'ethers';
import {check} from './config.mjs';

// Trusted, explicit deployments only. Neither token owner nor payment destination proves execution.
const main='0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
export const deployments=Object.freeze({1:main,8453:main,11155111:'0x8004A818BFB912233c491871b3d84c89A494BD9e'});
export const erc=new Interface(['function ownerOf(uint256) view returns(address)',
  'function getAgentWallet(uint256) view returns(address)']);

export function agentId(value){
  check(typeof value==='string' && /^(0|[1-9]\d{0,77})$/.test(value) && BigInt(value)<2n**256n,'Invalid ERC-8004 ID');
  return value;
}
export function identify(proof,subject){
  const {chainId,registry,id,block,blockHash,codeHash,ownerResult,walletResult}=proof;
  check(Number.isSafeInteger(chainId)&&!!deployments[chainId]&&registry===getAddress(deployments[chainId]),'Unknown ERC-8004 deployment');
  check(Number.isSafeInteger(block)&&block>0&&[blockHash,codeHash].every(s=>/^0x[a-f\d]{64}$/i.test(s)&&BigInt(s)!==0n)
    &&codeHash!==keccak256('0x'),'Invalid identity snapshot');
  const decode=(field,value)=>{
    check(/^0x[0-9a-f]{64}$/i.test(value),'Invalid contract response');
    return erc.decodeFunctionResult(field,value)[0];
  };
  const owner=decode('ownerOf',ownerResult),wallet=decode('getAgentWallet',walletResult);
  check(owner!==ZeroAddress,'No registered owner');
  const same=subject?.startsWith('0x')&&wallet!==ZeroAddress&&getAddress(subject)===wallet;
  return {chainId,registry,agentId:agentId(id),owner,wallet:wallet===ZeroAddress?null:wallet,block,blockHash,
    relation:!wallet||wallet===ZeroAddress?'未设置收款地址':same?'收款地址与签名地址同址，跨链操作归属仍需独立核实':
      '外部登记参考，未确认与观察地址关联'};
}
export async function lookupIdentity(rpc,chainId,id){
  agentId(id);
  check(Number.isSafeInteger(chainId)&&!!deployments[chainId]&&BigInt(await rpc('eth_chainId'))===BigInt(chainId),
    'Unexpected ERC-8004 network');
  const registry=getAddress(deployments[chainId]),tag=await rpc('eth_blockNumber');
  const header=async()=>{const b=await rpc('eth_getBlockByNumber',[tag,false]);
    check(b.number===tag,'Identity block mismatch');return b.hash};
  const blockHash=await header();
  const code=await rpc('eth_getCode',[registry,tag]);
  check(/^0x([\da-f]{2})+$/i.test(code)&&!/^0x0+$/i.test(code),'Registry not deployed');
  const read=name=>rpc('eth_call',[{to:registry,data:erc.encodeFunctionData(name,[id])},tag]);
  const proof={chainId,registry,id,block:Number(tag),blockHash,codeHash:keccak256(code),
    ownerResult:await read('ownerOf'),walletResult:await read('getAgentWallet')};
  check(blockHash===await header(),'ERC-8004 snapshot changed');
  identify(proof);
  return proof;
}
