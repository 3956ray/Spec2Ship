import {parseArgs} from 'node:util';
import {mkdir,writeFile,readFile,rename,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {Wallet,getAddress} from 'ethers';
import {collectActivity} from './collect-activity.mjs';
import {render} from './delivery/report.mjs';
import {freeze} from './delivery/freeze.mjs';
import {approve,basename,demoPair,issue,printPdf,receive,restore} from './delivery/pair.mjs';

async function main(){
  const command=process.argv[2];
  const allowed={
    demo:['proof','address','from','through','from-date','through-date','out','cache'],
    prepare:['proof','address','from','through','from-date','through-date','out','cache','issuer','id','revision','reason'],
    approve:['draft','accepted-ref'],issue:['draft','reviewer','registry','out'],
    check:['pair','trust','registry','name'],restore:['bundle','issuer','out']
  };
  if(!Object.hasOwn(allowed,command)) throw Error('Use demo, prepare, approve, issue, restore or check. See docs/risk-passport/delivery.md');
  const {values:v}=parseArgs({args:process.argv.slice(3),options:Object.fromEntries(allowed[command].map(k=>[k,{type:'string'}]))});
  const need=k=>{if(!v[k])throw Error('Required --'+k);return v[k]};
  const env=k=>{const val=process.env['SPEC2SHIP_'+k];if(!val)throw Error('Missing SPEC2SHIP_'+k);return val};
  const readJson=async p=>JSON.parse(await readFile(p));
  const save=(p,x)=>writeFile(p,x,{flag:'wx',mode:0o600});
  if(command==='check'){
    const name=v.name??basename;
    if(![basename,'rillo','guardian'].includes(name))throw Error('Choose --name rillo or guardian');
    const file=ext=>readFile(join(need('pair'),name+'.'+ext));
    const result=await receive(await file('html'),await file('pdf'),await readJson(need('trust')),v.registry);
    console.log(JSON.stringify(result,null,2));
    if(result.decision==='reject-current-use'||v.registry&&result.currentStatus!=='active')process.exitCode=2;
    return;
  }
  async function build(){
    if(command==='restore')return restore(need('bundle'),need('issuer'));
    if(command==='approve'||command==='issue'){
      const file=name=>join(need('draft'),name);
      const model=await readJson(file('draft.json')),pdf=await readFile(file('preview.pdf'));
      if(command==='approve'){
        const approval=await approve(model,pdf,new Wallet(env('REVIEW_KEY')),need('accepted-ref'));
        await save(file('approval.json'),JSON.stringify(approval));
        console.log('Reviewed',model.reportId,model.revision);return;
      }
      return issue(model,pdf,await readJson(file('approval.json')),need('reviewer'),new Wallet(env('PILOT_SIGNING_KEY')),need('registry'));
    }
    const scope={node:env('ME_NODE'),address:need('address'),
      fromDate:v['from-date'],throughDate:v['through-date'],fromHeight:v.from===undefined?undefined:Number(v.from),
      throughHeight:v.through===undefined?undefined:Number(v.through)};
    if(v.cache)scope.request=await (await import('./delivery/checkpoint.mjs')).checkpoint(v.cache,scope);
    const agentProof=v.proof?await readJson(v.proof):undefined;
    const collection=await collectActivity(scope);
    const secondary=process.env.SPEC2SHIP_SECONDARY_NODE;
    if(command==='demo')return demoPair(collection,{secondary,agentProof});
    const model=await freeze(collection,{agentProof,issuer:getAddress(need('issuer')),purpose:'pilot',secondary,
      reportId:v.id,revision:Number(v.revision??1),reason:v.reason??''});
    const pdf=await printPdf(model);
    await save(join(stage,'draft.json'),JSON.stringify(model));
    await save(join(stage,'preview.pdf'),pdf);
    await save(join(stage,'preview.html'),render(model,true));
    console.log('Review',model.reportId,model.activity.coverage,model.check.status);
  }
  if(command==='approve')return build();
  const dest=resolve(need('out'));
  await mkdir(dirname(dest),{recursive:true});
  await mkdir(dest,{mode:0o700});
  const stage=await mkdtemp(join(dest,'.pending-'));
  try{
    const pair=await build();
    if(pair){
      const client=join(stage,'客户交付');
      await mkdir(client);
      await save(join(client,basename+'.html'),pair.html);
      await save(join(client,basename+'.pdf'),pair.pdf);
      await save(join(stage,'trust.json'),JSON.stringify(pair.trust,null,2));
      console.log(pair.trust);
    }
    await rename(stage,join(dest,pair?'release':'review'));
  }finally{await rm(stage,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.code==='INVALID_ARGUMENT'?'Invalid signer or address':e.message);process.exitCode=1});
