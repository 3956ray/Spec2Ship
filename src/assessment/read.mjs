import {one} from '../commerce/db.mjs'
import {ensure} from '../commerce/proof.mjs'
import {inspect} from './chain.mjs'
import {orgId,verifyPrivate} from './private.mjs'

const iso=n=>n?new Date(Number(n)*1000).toISOString():null
export async function publicView(ctx,pool){
  const {registry,oracle,lender}=ctx.p
  const id=Number(await ctx.lender.latest(ctx.at))
  const view={chainId:400,registry,oracle,lender,checkedAt:iso(ctx.tip.timestamp),institutionActive:ctx.active,request:null}
  if(!id){
    view.institutionActive=ctx.active&&await ctx.registry.active(lender,ctx.mandate.epoch)
    return view
  }
  const {r,status,meets,monitoring}=await inspect(ctx,id)
  const row=pool&&await one(pool,`SELECT j.checks,j.checked,j.request_tx,j.source_height,a.tx
    FROM assessment_jobs j LEFT JOIN assessment_results a USING(oracle,id,version)
    WHERE j.oracle=$1 AND j.id=$2 AND j.version=$3`,[oracle,id,Number(r.version)])
  view.request={id,status,version:Number(r.version),meets,digest:r.digest,
    validUntil:iso(r.validUntil),monitorUntil:iso(r.monitorUntil),monitoring,
    fee:((Number(r.charges)-Number(r.refunded))/100).toFixed(2),height:row?.source_height??Number(r.height),
    checkedAt:row?.checked?.toISOString()??iso(r.checkedAt),checks:row?.checks??0,
    requestTx:row?.request_tx??null,callbackTx:row?.tx??null}
  // Confirmed receipts may lag a fresh cancellation, replacement or revocation.
  const [active,current]=await Promise.all([
    ctx.registry.active(lender,r.epoch),ctx.oracle.getRequestStatus(id)])
  if(!active){
    view.institutionActive=false
    Object.assign(view.request,{status:r.refunded?'Refunded':'Revoked',meets:null,monitoring:false})
  }else{
    ensure(r.version===current.version&&r.digest===current.digest&&r.refunded===current.refunded&&
      r.monitorUntil===current.monitorUntil,'Awaiting confirmations',503)
    if(status==='Active'){
      ensure(await ctx.oracle.verifyAssessment(id,r.digest)&&Number(r.validUntil)>Date.now()/1000,'Result changed',503)
    }
  }
  return view
}

export async function privateView(ctx,pool,keys,g,requestId){
  const p=ctx.p
  ensure(['buyer','reader'].includes(g.role)&&orgId(g.org)===p.org&&g.payer===p.payer,'Institution required',403)
  const id=requestId===null?Number(await ctx.lender.latest(ctx.at)):Number(requestId)
  ensure(Number.isSafeInteger(id)&&id>0,'Request not found',404)
  const {r,status}=await inspect(ctx,id)
  ensure(status==='Active'&&Number(r.validUntil)>Date.now()/1000,'Inactive assessment',409)
  const row=await one(pool,'SELECT sealed FROM assessment_results WHERE oracle=$1 AND id=$2 AND digest=$3',
    [p.oracle,id,r.digest])
  ensure(row,'Waiting for receipt confirmation',409)
  const proof=keys.open(row.sealed)
  const v=verifyPrivate(proof,p,r,id)
  // A revocation at the head takes precedence over a confirmed older grant.
  ensure(await ctx.oracle.verifyAssessment(id,r.digest),'Assessment has changed',409)
  return {id,version:v.version,digest:v.digest,subject:v.subject,score:v.score,grade:v.grade,validUntil:v.validUntil,proof}
}
