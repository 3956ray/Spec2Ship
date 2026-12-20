import {scoreAssessment} from '../src/passport/execution-score.mjs';
import {parseArgs} from 'node:util';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {basename,receive,demoPair} from './delivery/pair.mjs';
import {readPairBundle} from './verify-pair.mjs';
import {assess} from '../src/passport/assessment.mjs';
import {localPins} from './delivery/freeze.mjs';

async function main(){
  const {values:v}=parseArgs({options:Object.fromEntries(['pair','trust','proof','out'].map(k=>[k,{type:'string'}]))});
  if(!v.pair||!v.trust)throw Error('Use --pair DIR --trust FILE [--proof FILE] [--out NEW_TRIAL_DIR]');
  const file=ext=>readFile(join(v.pair,basename+'.'+ext));
  const html=await file('html'), pdf=await file('pdf');
  const original=await receive(html,pdf,JSON.parse(await readFile(v.trust)));
  if(original.decision==='reject-current-use')throw Error('Source edition expired or rejected');
  if(original.protocol){
    if(v.proof||v.out)throw Error('Use the separate witnessed address assessment for Agent attribution');
    console.log(JSON.stringify(original.protocol,null,2));
    return;
  }
  const model=JSON.parse(Buffer.from(readPairBundle(html).data,'base64'));
  const report=model.activity,evidence=Buffer.from(model.evidence,'base64');
  const agentProof=v.proof?JSON.parse(await readFile(v.proof)):model.agentProof;
  if(v.proof&&!agentProof)throw Error('Empty proof');
  const assessment=assess(report,JSON.parse(evidence).matches,agentProof,localPins());
  if(v.out){
    const pair=await demoPair({report,evidence},{agentProof});
    const client=join(v.out,'客户交付');
    await mkdir(v.out,{mode:0o700});
    await mkdir(client);
    await writeFile(join(client,basename+'.html'),pair.html);
    await writeFile(join(client,basename+'.pdf'),pair.pdf);
    await writeFile(join(v.out,'trust.json'),JSON.stringify(pair.trust,null,2));
  }
  console.log(JSON.stringify({source:original.reportId,revision:original.revision,currentStatus:original.currentStatus,
    sourceDigest:original.receiptDigest,coverage:report.coverage,derived:true,assessment,scoring:scoreAssessment(assessment)},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
