import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {parseBase} from '../collect-subject.mjs';
import {digest} from './freeze.mjs';

// Reuse fixed-height data only. Mutable index pages are always enumerated afresh.
export async function checkpoint(dir,scope,request=fetch){
  const base=parseBase(scope.node);
  const path=join(dir,digest(JSON.stringify([base,scope.address,scope.fromDate,scope.throughDate,scope.fromHeight,scope.throughHeight])));
  await mkdir(path,{recursive:true,mode:0o700});
  const marker=join(path,'snapshot.json');
  async function read(file){
    try{return await readFile(file,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
  }
  async function query(url,init){
    for(let i=0;;i++){
      const res=await request(url,init);
      if(![429,502,503,504].includes(res.status)||i>=3)return res;
      await res.body?.cancel();
      await delay(500*2**i,undefined,{signal:init?.signal});
    }
  }
  const prefix=base+'/cosmos/base/tendermint/v1beta1/blocks/';
  const old=await read(marker);
  const snapshot=old??await (await query(prefix+(scope.throughHeight??'latest'),{redirect:'error',signal:AbortSignal.timeout(20000)})).text();
  const pin=value=>{
    const b=JSON.parse(value),h=b.block.header;
    if(!b.block_id?.hash||!/^\d+$/.test(h.height))throw Error('Missing snapshot');
    return [h.chain_id,h.height,b.block_id.hash,h.time].join('|');
  };
  const expected=pin(snapshot);
  if(old){
    const actual=await query(prefix+JSON.parse(snapshot).block.header.height,{redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!actual.ok||pin(await actual.text())!==expected)throw Error('Snapshot changed. Start a new checkpoint');
  }else await writeFile(marker,snapshot,{flag:'wx',mode:0o600});
  return async(url,init)=>{
    if(url===prefix+'latest')return new Response(snapshot);
    if(!url.startsWith(prefix)&&!new URL(url).searchParams.get('events')?.startsWith('tx.height='))return query(url,init);
    const file=join(path,digest(url)+'.json');
    const stored=await read(file);
    if(stored){
      const {sha,body}=JSON.parse(stored);
      if(digest(body)!==sha)throw Error('Corrupt checkpoint');
      return new Response(body);
    }
    const res=await query(url,init);
    if(!res.ok)return res;
    const body=await res.text();
    if(Buffer.byteLength(body)>16000000)throw Error('Node reply exceeds supported size');
    const payload=JSON.parse(body);
    if(url.startsWith(prefix)&&payload.block?.header?.height===JSON.parse(snapshot).block.header.height&&pin(body)!==expected)
      throw Error('Snapshot changed during collection');
    if(payload.block||payload.tx_responses?.length){
      const tmp=file+randomUUID();
      await writeFile(tmp,JSON.stringify({body,sha:digest(body)}),{flag:'wx',mode:0o600});
      await rename(tmp,file);
    }
    return new Response(body);
  };
}
