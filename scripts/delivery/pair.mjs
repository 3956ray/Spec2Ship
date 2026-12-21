import {policy} from '../../src/passport/execution-score.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {Wallet,getAddress,verifyMessage,keccak256,ZeroHash} from 'ethers';
import {publish,verifyBundle} from '../../src/issuance/registry.ts';
import {sign} from '../../src/issuance/receipt.ts';
import {attachSignedBundle} from '../client-report/issue.mjs';
import {verifyPair,readPairBundle} from '../verify-pair.mjs';
import {digest,freeze,inspect} from './freeze.mjs';
import {render} from './report.mjs';

export const basename='指定地址风险护照';
export async function printPdf(model,view) {
  const dir=await mkdtemp(join(tmpdir(),'s2-print-'));
  const file=join(dir,'print.html'),dest=join(dir,'print.pdf');
  const browser=process.env.CHROME_BINARY || (process.platform==='darwin'?
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'chromium');
  try {
    await writeFile(file,render(model,true,view));
    // Never pass pilot secrets through to the print process.
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
      ['PATH','HOME','TMPDIR','LANG','SystemRoot','TEMP','USERPROFILE','LOCALAPPDATA'].includes(k)));
    await promisify(execFile)(browser,['--headless','--disable-gpu','--disable-background-networking','--no-first-run',
      '--no-pdf-header-footer','--user-data-dir='+join(dir,'profile'),'--print-to-pdf='+dest,pathToFileURL(file).href],
      {env,timeout:90000});
    const pdf=await readFile(dest);
    if(!pdf.subarray(0,5).equals(Buffer.from('%PDF-'))) throw Error('Invalid PDF');
    return pdf;
  } finally {await rm(dir,{recursive:true,force:true,maxRetries:3})}
}

const json=m=>Buffer.from(JSON.stringify(m));
function approvalText(model,pdf,acceptance) {
  return JSON.stringify(['Spec2Ship reviewer v1',digest(json(model)),digest(pdf),digest(render(model)),acceptance]);
}
function checkDraft(model,acceptance) {
  inspect(model);
  if(model.purpose!=='pilot'||model.scoring?.policy?.version!==policy.version||model.format!=='spec2ship/activity-pair/3') throw Error('Pilot draft required');
  if(typeof acceptance!=='string'||!acceptance.trim()||acceptance.length>120) throw Error('Scope acceptance reference required');
  if(model.check.status==='unverified') throw Error('Second source unavailable');
  if(model.revision>1 && !model.reason.trim()) throw Error('Correction reason required');
}
export async function approve(model,pdf,reviewer,acceptance){
  checkDraft(model,acceptance);
  if(getAddress(model.issuer)===reviewer.address) throw Error('Separate reviewer required');
  return {acceptance,signature:await reviewer.signMessage(approvalText(model,pdf,acceptance))};
}
export function checkApproval(model,pdf,approval,trustedReviewer,issuer){
  checkDraft(model,approval.acceptance);
  const recovered=verifyMessage(approvalText(model,pdf,approval.acceptance),approval.signature);
  if(recovered!==getAddress(trustedReviewer)||recovered===issuer||model.issuer!==issuer)
    throw Error('Reviewer or issuer mismatch');
}
async function assemble(model,pdf,receipt,view){
  const issuer=model.issuer;
  const html=Buffer.from(await attachSignedBundle(render(model,false,view),{receipt,issuer,data:json(model).toString('base64')},pdf));
  const expected={issuer,subject:model.subject.value,network:model.network,id:model.reportId,purpose:model.purpose,htmlSha256:digest(html)};
  const verified=verifyPair(html,pdf,expected);
  return {html,pdf,trust:{...expected,revision:verified.revision,receiptDigest:verified.receiptDigest}};
}
export async function demoPair(collection,options={},printer=printPdf) {
  const signer=Wallet.createRandom();
  const m=await freeze(collection,{issuer:signer.address,secondary:options.secondary,agentProof:options.agentProof});
  const pdf=await printer(m,options.view), issuedAt=Math.floor(Date.now()/1000);
  const receipt=await sign({subjectKind:'address',subject:m.subject.value,network:m.network,throughHeight:m.throughHeight,
    ruleVersion:m.ruleVersion,reportId:m.reportId,revision:1,action:'issue',purpose:'local-demo',issuer:signer.address,
    issuedAt,expiresAt:issuedAt+30*86400,jsonDigest:keccak256(json(m)),pdfDigest:keccak256(pdf),previous:ZeroHash,reason:''},signer);
  return assemble(m,pdf,receipt,options.view);
}
export async function issue(model,pdf,approval,reviewer,signer,registry) {
  checkApproval(model,pdf,approval,reviewer,signer.address);
  const {revision,reportId,reason}=model;
  if(revision>1) {
    const prior=JSON.parse(await readFile(join(registry,reportId,String(revision-1),'report.json')));
    const key=m=>JSON.stringify(['mode','fromDate','throughDate','fromHeight','throughHeight'].map(k=>m.activity.coverage[k]));
    if(key(prior)!==key(model)) throw Error('Use a new ID for a new scope');
  }
  // The signed JSON also binds the independent review. Keep customer acceptance references private.
  const sealed={...model,reviewDigest:digest(json(approval))};
  const result=await publish({registry,reportId,signer,action:revision===1?'issue':'correct',expectedRevision:revision-1,
    purpose:'pilot',reason,report:json(sealed),pdf});
  return restore(result.directory,signer.address);
}
export async function restore(directory,issuer){
  const [model,pdf,receipt]=await Promise.all(['report.json','report.pdf','receipt.json'].map(p=>readFile(join(directory,p))));
  const m=JSON.parse(model);
  if(m.issuer!==getAddress(issuer)||m.purpose!=='pilot'||!m.reviewDigest) throw Error('Invalid pilot record');
  return assemble(m,pdf,JSON.parse(receipt));
}
export async function receive(html,pdf,trust,registry){
  const result=verifyPair(html,pdf,trust);
  const {data}=readPairBundle(html);
  const model=JSON.parse(Buffer.from(data,'base64'));
  inspect(model);
  if(model.revision!==result.revision||model.issuer!==result.issuer||model.purpose!==result.purpose)
    throw Error('Signed edition differs from receipt');
  result.coverage=model.activity.coverage;
  if(['spec2ship/protocol-pair/1','spec2ship/protocol-pair/2'].includes(model.format))result.protocol=model.protocol;
  if(model.assessment) result.assessment={version:model.assessment.version,groups:model.assessment.groups,
    agents:model.assessment.agents,proofSha256:model.assessment.proofSha256};
  if(model.scoring)result.scoring=model.scoring;
  result.crossCheck=model.check.status;
  if(trust.revision!==result.revision||trust.receiptDigest!==result.receiptDigest) throw Error('Unexpected edition');
  if(registry){
    try{
      const state=await verifyBundle(join(registry,result.reportId,String(result.revision)),result.issuer,registry);
      if(state.receiptDigest!==result.receiptDigest) throw Error('Different registry record');
      result.currentStatus=state.status;
      result.latestRevision=state.latestRevision;
    } catch { result.currentStatus='unverified' }
  }
  if(result.time!=='within-window'||!['active','unverified'].includes(result.currentStatus)) result.decision='reject-current-use';
  return result;
}
