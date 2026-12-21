#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const {values} = parseArgs({options:{chain:{type:'boolean'},commerce:{type:'boolean'}}});
const root = fileURLToPath(new URL('../../../../',import.meta.url));
const base = join(root,'.agents/skills/verify-spec2ship/evidence');
mkdirSync(base,{recursive:true});
const path = mkdtempSync(join(base,'product-'));
const checks = [
  ['doctor','node','src/cli.ts','--dataset','testnet','--address','me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7'],
  ['P1-P2','python3','.agents/skills/verify-spec2ship/scripts/drive.py'],
  ['P7','npm','run','release:verify'],
  ['P9','node','scripts/verify-pair.mjs'],
  ['P11','node','--test','tests/dynamic-pair.test.mjs'],
  ['P12','node','--test','tests/assessment.test.mjs','tests/assessment-ui.test.mjs'],
  ['P13','node','--test','tests/execution-score.test.mjs','tests/assessment-ui.test.mjs'],
  ['P14','node','--test','tests/protocol-identity.test.mjs'],
  ['P15','node','--test','tests/protocol-history.test.mjs'],
  ['P16','node','--test','tests/protocol-results.test.mjs'],
  ['P17','node','--test','tests/protocol-behavior.test.mjs'],
  ['P28-P29','npm','run','verify:soak'],
  ['P30','npm','run','verify:recovery'],
  ['P32','node','--test','tests/portal.test.mjs'],
  ['P31','node','--test','tests/protocol-reports.test.mjs'],
  ['types','npm','run','typecheck'],
  ['knowledge','python3','scripts/kb_lint.py'],
  ['regression','npm','test'],
];
if (values.chain) checks.push(['P10','node','scripts/evm/verify-link.mjs']);
if (values.chain) checks.push(['P37-local','npm','run','verify:registry']);
if (values.chain && values.commerce) checks.push(['P38-P40-local','npm','run','verify:feed']);
if (values.chain && values.commerce) checks.push(['P41-P44-local','npm','run','verify:assessment']);
if (values.chain) checks.push(['P35-local','npm','run','verify:me-payment']);
if (values.commerce) checks.push(['P18-P21-P36-local','npm','run','verify:commerce']);
if (values.commerce) checks.push(['P22-P24','npm','run','verify:lifecycle']);
if (values.commerce) checks.push(['P25-P27','npm','run','verify:monitor']);
if (values.commerce) checks.push(['P33','npm','run','verify:checkout']);
if (values.commerce) checks.push(['P32-browser','npm','run','verify:portal']);
const report = {createdAt:new Date().toISOString(),checks:[],excluded:['ME deployment','live node independence','customer adoption','real Agent attribution','visual review']};
if (!values.chain) report.excluded.push('P10 local EVM','P35 local x402','P37 local registry');
if (!values.commerce) report.excluded.push('P18-P27/P33/P36 PostgreSQL integration and P32 browser');
if (!(values.chain && values.commerce)) report.excluded.push('P38-P40 integrated local feed','P41-P44 integrated local oracle');
report.excluded.push('live lending assessment','live Registry publication','public x402 settlement','production issuer status','24h live observation','physical failover drills','multi-zone failover');
console.log('Evidence', path);
for (const [name,cmd,...args] of checks) {
  const result = spawnSync(cmd,args,{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:8000000});
  writeFileSync(join(path,name+'.log'),[result.stdout,result.stderr,result.error?.message].filter(Boolean).join('\n'));
  const passed = result.status === 0;
  report.checks.push({name,cmd,args,passed,exit:result.status});
  writeFileSync(join(path,'summary.json'),JSON.stringify(report,null,2)+'\n');
  console.log(name,passed?'PASS':'FAIL');
  if (!passed) {process.exitCode=1;break;}
}
console.log('Excluded',report.excluded.join(', '));
