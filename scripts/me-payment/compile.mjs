import solc from 'solc'
import {readFileSync} from 'node:fs'

export function testToken(probe=false){
  const name='PassportTestToken.sol'
  const input={language:'Solidity',sources:{[name]:{content:readFileSync('contracts/'+name,'utf8')}},
    settings:{evmVersion:'paris',optimizer:{enabled:true,runs:200},
      outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}
  if(probe)input.sources['Probe.sol']={content:readFileSync('scripts/me-payment/Probe.sol','utf8')}
  const out=JSON.parse(solc.compile(JSON.stringify(input),{import:path=>{
    if(!path.startsWith('@openzeppelin/contracts/')||path.includes('..'))return {error:'Unknown import'}
    return {contents:readFileSync('node_modules/'+path,'utf8')}
  }}))
  const errors=out.errors?.filter(e=>e.severity==='error')
  if(errors?.length)throw Error(errors.map(e=>e.formattedMessage).join('\n'))
  const c=probe?out.contracts['Probe.sol'].Probe:out.contracts[name].PassportTestToken
  return {abi:c.abi,bytecode:'0x'+c.evm.bytecode.object}
}
