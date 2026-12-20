import {snapshot,samples,externalIdentity} from '../scripts/protocol/samples.mjs';
import {agentId,identify} from '../src/passport/protocol/identity.mjs';
import {collection} from '../src/passport/protocol/index.mjs';
import {validateAddress} from '../scripts/collect-subject.mjs';

// Clients select evidence, never supply a precomputed score, authority, contract URL or filesystem path.
export function createProtocolHandler({remember,read=snapshot,identity=externalIdentity}){
  let active=0,latest=0;
  return async function(req,res){
    const url=new URL(req.url,'http://localhost');
    function reply(code,value){
      res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
      res.end(JSON.stringify(value));
    }
    if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host??'')||
      req.headers.origin&&req.headers.origin!=='http://'+req.headers.host||
      ['cross-site','same-site'].includes(req.headers['sec-fetch-site']))return reply(403,{error:'请在本机工作台操作。'});
    if(active>=3)return reply(429,{error:'请稍后重试。'});
    active++;
    try{
      if(url.pathname==='/api/identity'){
        if(req.method!=='GET')return reply(405,{error:'仅支持查询。'});
        const id=agentId(url.searchParams.get('id'));
        if([...url.searchParams].length!==1)throw Error('input');
        try{return reply(200,identify(await identity(id)))}
        catch{return reply(503,{error:'外部登记查询不可用。请检查已配置的网络、登记编号及节点。'})}
      }
      if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||
        !/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return reply(403,{error:'请在本机工作台查询。'});
      let body='';
      for await(const buf of req){body+=buf;if(body.length>8192)return reply(413,{error:'查询范围过大。'})}
      const data=JSON.parse(body);
      const {sample,address,hashes,id}=data;
      if(!samples.includes(sample)||Object.keys(data).some(k=>!['sample','address','hashes','id'].includes(k)))throw Error('input');
      if(id!==undefined)agentId(id);
      if(address!==undefined){
        if(typeof address!=='string'||sample==='guardian')throw Error('input');
        validateAddress(address);
      }
      if(hashes!==undefined&&(!Array.isArray(hashes)||!hashes.length||hashes.length>20||sample!=='guardian'||
        hashes.some(h=>typeof h!=='string'||!/^0x[a-f0-9]{64}$/.test(h))||new Set(hashes).size!==hashes.length))throw Error('input');
      const sequence=++latest;
      try{
        const input=await read(sample,{address,hashes,live:!!(address||hashes)});
        if(id!==undefined)input.external=await identity(id);
        const c=collection(input);
        if(sequence!==latest)return reply(409,{error:'已有更新的查询。'});
        return reply(200,{protocol:c.protocol,...remember(c)});
      }catch{return reply(422,{error:'无法验证本次资料。请检查协议、网络、授权及交易是否属于同一主体。'})}
    }catch{return reply(400,{error:'请检查地址、登记编号或交易哈希。'})}
    finally{active--}
  };
}
