import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { Wallet } from 'ethers';
import { publish } from '../src/issuance/registry.ts';
import { verifyPortableReport } from '../src/issuance/portable.ts';
import type { Receipt } from '../src/issuance/receipt.ts';

const ui = await readFile(new URL('../web/assets/verification.js', import.meta.url), 'utf8');
const report = await readFile(new URL('../web/resources/beta-executor-passport.json', import.meta.url));
const pdf = Buffer.from('%PDF-1.7\ntest document');
type NodeStub = ReturnType<typeof element>;
function element() {
  return {textContent:'', children:[] as {textContent:string}[], files:[], classList:{toggle() {}}, addEventListener() {},
    append(...children: {textContent:string}[]) { this.children.push(...children); },
    replaceChildren() { this.children.length = 0; }};
}

async function openPage(issuer: string, bundled: Receipt, served: Receipt, bytes: Buffer, status: object) {
  const elements = new Map<string,NodeStub>();
  function get(id: string) {
    if (!elements.has(id)) elements.set(id,element());
    return elements.get(id)!;
  }
  const checked: string[] = [];
  runInNewContext(ui,{
    window:{PASSPORT_ISSUANCE:{issuer,version:'test',bundles:{'pilot-01':{receipt:bundled}}},
      PassportVerifier:{verifyPortableReport}},
    document:{getElementById:get,createElement:element},location:{protocol:'http:',search:'?report=pilot-01'},
    URLSearchParams, TextDecoder, atob, Uint8Array, Date,
    fetch:async (path: string) => {
      checked.push(path);
      if (path.endsWith('receipt.json')) return {ok:true,json:async()=>served};
      if (path.startsWith('api/report-status')) return {ok:true,json:async()=>status};
      return {ok:true,arrayBuffer:async()=>Uint8Array.from(path.endsWith('.json') ? bytes : pdf).buffer};
    },
  });
  await new Promise<void>(resolve=>setImmediate(resolve));
  return {get,checked};
}

test('HTTP proof, metadata and status refer to the same frozen release record',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'passport-http-page-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const signer=Wallet.createRandom();
  const input={signer,reportId:'pilot-01',action:'issue',purpose:'pilot',expectedRevision:0,reason:'',pdf} as const;
  const original=await publish({...input,registry:join(dir,'original'),report});
  const bundled=JSON.parse(await readFile(join(original.directory,'receipt.json'),'utf8'));
  const ok=await openPage(signer.address,bundled,bundled,report,{authority:'unconfigured'});
  assert.equal(ok.get('auth').textContent,'签名与文件一致');
  assert.equal(ok.get('state').textContent,'当前状态待核验');
  assert.ok(ok.get('meta').children.some(node=>node.textContent===signer.address));
  const wrongStatus=await openPage(signer.address,bundled,bundled,report,{authority:'configured-local',status:'active',
    reportId:'different',revision:1,issuer:signer.address,receiptDigest:'0x00',asOf:Math.floor(Date.now()/1000)});
  assert.equal(wrongStatus.get('state').textContent,'当前状态待核验');
  assert.match(wrongStatus.get('state-note').textContent,/不一致/);

  // Both filesets really are signed by the same key under the same id and revision.
  const competing=Buffer.from(JSON.stringify({...JSON.parse(report.toString()),throughHeight:123}));
  const other=await publish({...input,registry:join(dir,'other'),report:competing});
  const swapped=JSON.parse(await readFile(join(other.directory,'receipt.json'),'utf8'));
  const mismatch=await openPage(signer.address,bundled,swapped,competing,{});
  assert.equal(mismatch.get('auth').textContent,'核验未通过');
  assert.equal(mismatch.get('meta').children.length,0);
  assert.ok(mismatch.checked.every(url=>!url.startsWith('api/report-status')));
});
