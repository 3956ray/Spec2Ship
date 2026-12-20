import {readFile} from 'node:fs/promises';
import {agentId,lookupIdentity} from '../../src/passport/protocol/identity.mjs';
import {accounts,check} from '../../src/passport/protocol/config.mjs';
import {readGuardian} from './evm.mjs';
import {readRillo} from './hub.mjs';
import {provider} from './rpc.mjs';

export const samples=[...Object.keys(accounts),'guardian'];
export async function snapshot(sample,{live=false,address,hashes}={}){
  check(samples.includes(sample),'Unknown sample');
  check((!address&&!hashes)||live,'Use --live for new data');
  check(sample==='guardian'?!address:!hashes,'Wrong address or hashes for adapter');
  if(!live){
    const directory=sample==='guardian'?'':'p17/';
    return JSON.parse(await readFile(new URL('../../fixtures/protocol/'+directory+sample+'.json',import.meta.url)));
  }
  return sample==='guardian'?readGuardian(hashes):readRillo(address??accounts[sample]);
}

export async function externalIdentity(id,env=process.env){
  agentId(id);
  if(!env.SPEC2SHIP_ERC8004_RPC)throw Error('Set SPEC2SHIP_ERC8004_RPC');
  return lookupIdentity(provider(env.SPEC2SHIP_ERC8004_RPC),Number(env.SPEC2SHIP_ERC8004_CHAIN??1),id);
}
