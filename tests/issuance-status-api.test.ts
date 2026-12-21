import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Wallet } from 'ethers';
import { publish } from '../src/issuance/registry.ts';

const { handleReportStatus } = await import(new URL('../web/status-api.mjs', import.meta.url).href);
const report = await readFile(new URL('../web/resources/beta-executor-passport.json', import.meta.url));
const route = '/api/report-status?id=pilot-01&revision=1';

async function call(url: string, env: Record<string,string>, method = 'GET') {
  let status = 0;
  let headers: Record<string,string> = {};
  let payload = '';
  const handled = await handleReportStatus({url,method}, {
    writeHead(code: number, fields: Record<string,string>) { status = code; headers = fields; },
    end(text: string) { payload = text; },
  }, env);
  return { handled, status, headers, body: payload ? JSON.parse(payload) : null };
}

test('status route restricts query arguments and never elects its caller as authority', async () => {
  assert.equal((await call('/customer.html',{})).handled, false);
  for (const url of [route+'&issuer=fromCaller', route+'&id=other', route.replace('pilot-01','..%2Fprivate'),
    route.replace('revision=1','revision=0'),route.replace('revision=1','revision=1.2')]) {
    assert.equal((await call(url,{})).status,400);
  }
  assert.equal((await call(route,{},'POST')).status,405);
  assert.equal((await call(route,{})).body.authority,'unconfigured');
  assert.equal((await call(route,{SPEC2SHIP_STATUS_REGISTRY:'local'})).status,503);
});

test('signed archive remains downloadable while the configured registry changes version and status', async t => {
  const registry = await mkdtemp(join(tmpdir(),'passport-status-'));
  t.after(() => rm(registry,{recursive:true,force:true}));
  const signer = Wallet.createRandom();
  const env = {SPEC2SHIP_TRUSTED_ISSUER:signer.address, SPEC2SHIP_STATUS_REGISTRY:registry};
  const input = {registry,signer,reportId:'pilot-01',purpose:'pilot',reason:'',action:'issue',expectedRevision:0} as const;
  assert.equal((await call(route,env)).status,404);
  const original = await publish({...input,report});
  const response = await call(route,env);
  assert.equal(response.status,200);
  assert.equal(response.headers['Cache-Control'],'no-store');
  assert.equal(response.body.status,'active');
  assert.equal(response.body.authority,'configured-local');
  assert.equal(response.body.issuer,signer.address);
  assert.equal(response.body.reportId,input.reportId);
  assert.match(response.body.receiptDigest,/^0x[0-9a-f]{64}$/);
  const wrongIssuer = await call(route,{...env,SPEC2SHIP_TRUSTED_ISSUER:Wallet.createRandom().address});
  assert.equal(wrongIssuer.status,503);
  assert.equal(wrongIssuer.body.status,'unverified');
  await publish({...input,action:'correct',report,expectedRevision:1,reason:'Amended evidence'});
  assert.equal((await call(route,env)).body.status,'superseded');
  assert.equal((await call(route.replace('revision=1','revision=2'),env)).body.status,'active');
  await publish({...input,action:'revoke',expectedRevision:2,reason:'Withdrawn'});
  assert.equal((await call(route,env)).body.status,'revoked');
  await writeFile(join(original.directory,'report.json'),Buffer.concat([report,Buffer.from('\n')]));
  assert.equal((await call(route,env)).body.status,'unverified');
});
