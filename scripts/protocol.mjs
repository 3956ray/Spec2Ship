import {parseArgs} from 'node:util';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {basename,demoPair,receive} from './delivery/pair.mjs';
import {collection} from '../src/passport/protocol/index.mjs';
import {identify} from '../src/passport/protocol/identity.mjs';
import {snapshot,externalIdentity} from './protocol/samples.mjs';

async function main(){
  const {values:v}=parseArgs({options:{live:{type:'boolean'},...Object.fromEntries(
    ['lang','sample','id','address','hashes','save','input','out'].map(k=>[k,{type:'string'}]))}});
  if(!v.sample&&!v.input&&v.id!==undefined&&Object.keys(v).length===1){
    console.log(JSON.stringify(identify(await externalIdentity(v.id)),null,2));
    return;
  }
  if(v.input&&(v.sample||v.live||v.address||v.hashes))throw Error('Choose --sample or --input');
  const input=v.input?JSON.parse(await readFile(v.input)):await snapshot(v.sample,
    {live:v.live,address:v.address,hashes:v.hashes?.split(',')});
  if(v.id!==undefined)input.external=await externalIdentity(v.id);
  const c=collection(input);
  if(v.save)await writeFile(v.save,JSON.stringify(input)+'\n',{flag:'wx',mode:0o600});
  if(!v.out){console.log(JSON.stringify(c.protocol,null,2));return}
  const lang=v.lang??'zh-CN';
  if(!['zh-CN','en'].includes(lang))throw Error('Choose --lang en or zh-CN');
  const name=lang==='en'?(input.kind==='guardian'?'guardian':'rillo'):basename;
  const {html,pdf,trust}=await demoPair(c,{view:{lang,pdfFile:name+'.pdf'}});
  const checked=await receive(html,pdf,trust);
  const dir=join(v.out,lang==='en'?'reports':'客户交付');
  await mkdir(v.out,{mode:0o700});
  await mkdir(dir);
  const save=(file,bytes)=>writeFile(file,bytes,{flag:'wx',mode:0o600});
  await save(join(dir,name+'.html'),html);
  await save(join(dir,name+'.pdf'),pdf);
  await save(join(v.out,'trust.json'),JSON.stringify(trust,null,2)+'\n');
  console.log(JSON.stringify({dir,subject:checked.subject,role:c.protocol.identity.role,through:checked.coverage.throughHeight,
    score:checked.scoring.protocol.points,grade:checked.scoring.protocol.grade,summary:c.protocol.score.summary,control:c.protocol.control,signedFiles:checked.signedFiles}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
