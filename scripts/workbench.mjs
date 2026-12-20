// Build the synthetic example in a separate process. Its temporary trust pins
// must never be available to the real report issuer.
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';

mkdirSync('tmp',{recursive:true});
const base=mkdtempSync('tmp/agent-');
const dir=join(base,'example');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
  ['PATH','HOME','TMPDIR','LANG','SystemRoot','TEMP','USERPROFILE','LOCALAPPDATA','CHROME_BINARY'].includes(k)));
execFileSync(process.execPath,['scripts/delivery/agent-example.mjs',dir],{env,stdio:'inherit'});
process.env.SPEC2SHIP_EXAMPLE=base;
await import('../web/serve.mjs');
