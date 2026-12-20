import {randomUUID} from 'node:crypto';
import {basename,demoPair} from '../scripts/delivery/pair.mjs';

// Only server-collected snapshots may reach the renderer. No key or file path is taken from HTTP.
export function createPreview(generate=demoPair, now=Date.now) {
  let slot, busy=false, cleanup;
  function remember(result) {
    clearTimeout(cleanup);
    slot=undefined;
    if(result.evidence.length>24000000 || result.report.activities.length>10000) return {};
    const token=randomUUID();
    slot={token,result,expires:now()+600000,pairs:new Map()};
    cleanup=setTimeout(()=>{slot=undefined},600000);
    cleanup.unref();
    return {previewToken:token};
  }
  async function handle(req,res){
    function reply(code,value){
      res.writeHead(code,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
      res.end(JSON.stringify(value));
    }
    if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||
       !/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return reply(403,{error:'请从本机查询页生成。'});
    if(busy)return reply(429,{error:'已有报告在生成，请稍后重试。'});
    let data='';
    for await(const text of req){
      data+=text;
      if(data.length>200)return reply(413,{error:'请求过长。'});
    }
    let token,lang;
    try {({token,lang='zh-CN'}=JSON.parse(data))}catch{return reply(400,{error:'请求无效。'})}
    const current=slot;
    if(!current||current.expires<=now()||token!==current.token)return reply(410,{error:'快照已过期或被新查询替换，请重新查询。'});
    const kind=current.result.protocolInput?.kind;
    if(!['zh-CN','en'].includes(lang)||(lang==='en'&&!['rillo','guardian'].includes(kind)))
      return reply(400,{error:'该报告不支持所选语言。'});
    const name=lang==='en'?kind:basename;
    busy=true;
    try{
      // A language changes both signed files. Never reuse another edition's PDF or trust record.
      if(!current.pairs.has(lang)){
        const pair=await generate(current.result,{secondary:process.env.SPEC2SHIP_SECONDARY_NODE,
          view:{lang,pdfFile:name+'.pdf'}});
        current.pairs.set(lang,pair);
      }
      if(slot!==current||current.expires<=now())return reply(410,{error:'快照已更新，请重新查询。'});
      const {html,pdf,trust}=current.pairs.get(lang);
      reply(200,{basename:name,html:html.toString('base64'),pdf:pdf.toString('base64'),trust});
    }catch(e){
      reply(422,{error:e.message.startsWith('Source conflict')?'来源冲突，已阻断生成。':'生成未完成，请检查来源、证据和本机 Chrome 环境。'});
    }finally{busy=false}
  }
  return {remember,handle};
}
