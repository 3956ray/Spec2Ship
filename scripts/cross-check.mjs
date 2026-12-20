import { isDeepStrictEqual, parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectActivity } from './collect-activity.mjs';
import { parseBase } from './collect-subject.mjs';

function observation({report, evidence}) {
  const {blocks,matches} = JSON.parse(evidence);
  const key = m => m.txHash + '/' + m.messageIndex;
  const order = (a,b) => key(a).localeCompare(key(b));
  return {
    network:report.network, subject:report.subject, rule:report.ruleVersion, coverage:report.coverage,
    blocks:blocks.map(({height,blockHash,parentHash,time,manifest})=>({height,blockHash,parentHash,time,manifest})),
    activities:report.activities.toSorted(order), matches:matches.sort(order),
  };
}

export async function compareNodes({primary,secondary,...scope}, collect = collectActivity) {
  const origins = [primary,secondary].map(node=>new URL(parseBase(node)).origin);
  if (origins[0] === origins[1]) throw Error('Different origins required');
  if (!scope.fromHeight || !scope.throughHeight) throw Error('Use a fixed range');
  const results = await Promise.allSettled([primary,secondary].map(node=>collect({...scope,node})));
  const sources = results.map((r,i)=>({origin:origins[i],state:r.status,
    digest:r.status==='fulfilled' ? r.value.report.sources[0].sha256 : null}));
  if (results.some(r=>r.status==='rejected')) return {status:'unverified',sources};
  const [a,b] = results.map(r=>observation(r.value));
  const differences = Object.keys(a).filter(key=>!isDeepStrictEqual(a[key],b[key]));
  const status = differences.length ? 'conflict' : a.coverage.partial ? 'unverified' : 'matched';
  return {status,sources,differences,network:a.network,subject:a.subject,rule:a.rule,
    from:a.coverage.fromHeight,through:a.coverage.throughHeight,independence:'unverified'};
}

async function main() {
  const {values:v} = parseArgs({options:Object.fromEntries(
    ['primary','secondary','address','from','through'].map(k=>[k,{type:'string'}]))});
  if (!v.primary || !v.secondary || !v.address) throw Error('Supply two REST URLs, address, from and through');
  const result = await compareNodes({primary:v.primary, secondary:v.secondary,address:v.address,
    fromHeight:Number(v.from),throughHeight:Number(v.through)});
  console.log(JSON.stringify(result,null,2));
  if (result.status !== 'matched') process.exitCode=2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
