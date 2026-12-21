// Build the two standalone testnet examples. Keep verification pins out of the customer folder.
import {parseArgs} from 'node:util';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {collection} from '../src/passport/protocol/index.mjs';
import {demoPair,receive} from './delivery/pair.mjs';
import {snapshot} from './protocol/samples.mjs';

const {values:{out,input}}=parseArgs({options:{out:{type:'string'},input:{type:'string'}}});
if(!out)throw Error('Provide a new directory with --out');
const reports=[];
for(const [key,sample] of [['rillo','agent'],['guardian','guardian']]){
  const raw=input?JSON.parse(await readFile(join(input,key+'.json'),'utf8')):await snapshot(sample);
  if(raw.kind!==key)throw Error('Wrong protocol for '+key);
  const c=collection(raw);
  for(const lang of ['en','zh-CN']){
    const view={lang,pdfFile:key+'.pdf'};
    const {html,pdf,trust}=await demoPair(c,{view});
    const status=await receive(html,pdf,trust);
    if(status.signedFiles!=='match'||status.time!=='within-window')throw Error('Check failed');
    reports.push({lang,key,html,pdf,trust});
    console.log(lang,key,status.signedFiles,status.protocol.score.summary);
  }
}
await mkdir(out,{mode:0o700});
for(const folder of ['en','zh-CN','verification'])await mkdir(join(out,folder),{mode:0o700});
for(const {lang,key,html,pdf,trust} of reports){
  const save=(file,data)=>writeFile(join(out,file),data,{flag:'wx',mode:0o600});
  await save(join(lang,key+'.html'),html);
  await save(join(lang,key+'.pdf'),pdf);
  await save(join('verification',lang+'-'+key+'.trust.json'),JSON.stringify(trust,null,2)+'\n');
}
await copyFile(new URL('./delivery/reports-en.html',import.meta.url),join(out,'en','index.html'));
