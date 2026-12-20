// Read-only public data. A transient gateway error must never be interpreted as an empty result.
export async function readPublic(url,options={}){
  const {signal}=options;
  for(let i=0;i<3;i++){
    signal?.throwIfAborted();
    try{
      const res=await fetch(url,{...options,redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});
      if(i===2||![429,502,503,504].includes(res.status))return res;
      await res.body?.cancel();
    }catch(e){if(i===2||signal?.aborted)throw e}
    await new Promise(resolve=>setTimeout(resolve,500*(i+1)));
  }
}

export function provider(url,request=readPublic){
  const u=new URL(url);
  if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPS RPC required');
  let seq=0;
  return async(method,params=[])=>{
    if(!['eth_chainId','eth_blockNumber','eth_getCode','eth_call','eth_getTransactionByHash',
      'eth_getTransactionReceipt','eth_getBlockByNumber','eth_getLogs'].includes(method))throw Error('Unsupported read');
    const id=++seq;
    const res=await request(url,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',method,params,id})});
    if(!res.ok)throw Error('RPC HTTP '+res.status);
    const data=await res.json();
    if(data.id!==id||data.jsonrpc!=='2.0'||data.error||data.result==null)throw Error('RPC unavailable: '+method);
    return data.result;
  };
}
