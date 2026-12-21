import {id,keccak256,toUtf8Bytes} from 'ethers'
import {aggregate,behaviorPolicy} from '../../src/passport/protocol/behavior.mjs'

export const model=id(behaviorPolicy.version+':synthetic-testnet')
export const types={
  ScoreConsent:[
    ['subject','address'],['issuer','address'],['model','bytes32'],['version','uint64'],
    ['observedBlock','uint64'],['validUntil','uint64'],['score','uint16'],
    ['coverage','uint8'],['digest','bytes32']
  ].map(([name,type])=>({name,type}))
}

// Fictional observations exercise the same aggregation and coverage gates as P17.
// No address, loan or score from a customer order is written to the public chain.
export function sample(subject,version,observedBlock,validUntil) {
  if(![1,2].includes(version))throw Error('Unknown demonstration snapshot')
  const rows=Array.from({length:15},(_,i)=>({
    id:i+1,txHash:'synthetic-'+(i+1),time: new Date(Date.UTC(2026,11,1+i)).toISOString()
  }))
  const dimension=(key,good,ids)=>({key,good,total:ids.length,ids,pending:[]})
  const ids=rows.map(r=>r.id)
  const dimensions=[dimension('execution',15,ids),dimension('authorization',7,ids.slice(0,7)),
    dimension('finance',version===1?4:5,ids.slice(7,13)),dimension('risk',0,[])]
  const result=aggregate(dimensions,rows)
  if(result.points==null)throw Error('No eligible score')
  const report={kind:'synthetic-testnet',chainId:400,subject,model,version,observedBlock,validUntil,
    dimensions,rows,points:result.points,grade:result.grade,weight:result.weight}
  const entry={version,observedBlock,validUntil,score:Math.round(result.points*10),
    coverage:result.weight,revoked:false,digest:keccak256(toUtf8Bytes(JSON.stringify(report)))}
  return {entry,report}
}

export function approve(wallet,registry,issuer,entry) {
  const domain={name:'Risk Passport Testnet',version:'1',chainId:400,verifyingContract:registry}
  return wallet.signTypedData(domain,types,{subject:wallet.address,issuer,model,...entry})
}
