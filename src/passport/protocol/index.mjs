import {isDeepStrictEqual} from 'node:util';
import {check,network} from './config.mjs';
import {identify} from './identity.mjs';
import {analyzeRillo} from './rillo.mjs';
import {guardian} from './guardian.mjs';
import {protocolPolicy,scoreProtocol} from './score.mjs';

import {evaluate,behaviorPolicy,originalBehaviorPolicy} from './behavior.mjs';

export const legacyFormat='spec2ship/protocol-pair/1';
export const format='spec2ship/protocol-pair/2';
function parse(input,legacy,policy=behaviorPolicy){
  check(['guardian','rillo'].includes(input.kind),'Unsupported protocol');
  const p=input.kind==='guardian'?guardian(input):analyzeRillo(input,{legacy});
  p.identity.erc8004=input.external?identify(input.external,p.subject):null;
  if(legacy){p.score=scoreProtocol(p.rows);return p}
  delete p.addressScore;
  return evaluate(p,input.kind==='guardian',policy);
}
export function analyze(input){
  return parse(input,false);
}

export function collection(protocolInput){
  const protocol=analyze(protocolInput);
  return {protocolInput,protocol,report:{activities:protocol.rows},evidence:Buffer.from(JSON.stringify(protocolInput))};
}

// Separate protocol editions avoid changing the meaning of previously signed address grades.
export function freezeProtocol(input,options){
  return build(input,options,false);
}
function build(protocolInput,{reportId,issuer,purpose,revision,preparedAt=new Date().toISOString()},legacy,version=behaviorPolicy.version){
  check(purpose==='local-demo'&&revision===1&&Number.isFinite(Date.parse(preparedAt)),'Protocol editions require local preview');
  const policy=legacy?protocolPolicy:version===originalBehaviorPolicy.version?originalBehaviorPolicy:behaviorPolicy;
  const protocol=parse(protocolInput,legacy,policy);
  const {throughHeight,score,addressScore,partial}=protocol;
  const coverage=protocolInput.kind==='guardian'?
    {mode:'selected-requests',throughHeight,partial,transactions:protocol.rows.map(r=>r.txHash)}:
    {...protocolInput.report.coverage,partial,authorizationIndex:protocolInput.context.index.complete};
  const model={format:legacy?legacyFormat:format,reportId,issuer,purpose,revision,preparedAt,protocolInput,protocol,
    subject:{kind:'address',value:protocol.subject},network:protocolInput.kind==='guardian'?'eip155:400':network,
    throughHeight,ruleVersion:policy.version,activity:{coverage},check:{status:'single'},
    scoring:{policy,protocol:score,...(legacy?{address:addressScore}:{}),agents:[]}};
  return model;
}
export function inspectProtocol(model){
  const expected=build(model.protocolInput,model,model.format===legacyFormat,model.ruleVersion);
  check(isDeepStrictEqual(model,expected),'Protocol edition mismatch');
  return {rows:model.protocol.rows};
}
