import {readFileSync} from 'node:fs'
import solc from 'solc'

export function compile() {
  const names=['InstitutionRegistry','AssessmentOracle','InstitutionalLender']
  const sources=Object.fromEntries(names.map(name=>[name+'.sol',{
    content:readFileSync('contracts/'+name+'.sol','utf8')
  }]))
  const input={language:'Solidity',sources,settings:{
    evmVersion:'paris',optimizer:{enabled:true,runs:200},
    outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}
  }}
  const out=JSON.parse(solc.compile(JSON.stringify(input),{import:path=>{
    if(!path.startsWith('@openzeppelin/contracts/')||path.includes('..'))return {error:'Unknown import'}
    return {contents:readFileSync('node_modules/'+path,'utf8')}
  }}))
  const errors=out.errors?.filter(e=>e.severity==='error')
  if(errors?.length)throw Error(errors.map(e=>e.formattedMessage).join('\n'))
  return names.map(name=>{
    const artifact=out.contracts[name+'.sol'][name]
    return {name,abi:artifact.abi,bytecode:'0x'+artifact.evm.bytecode.object}
  })
}

import {Interface} from 'ethers'
export function interfaces(builds=compile()){
  return Object.fromEntries(builds.map(build=>[build.name,new Interface(build.abi).format()]))
}
if(process.argv[1]?.endsWith('/assessment/compile.mjs'))console.log(JSON.stringify(interfaces(),null,2))
