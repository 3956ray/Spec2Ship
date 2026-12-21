import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

type Files = { reportText: string; evidenceText: string };
type View = { validate: (files: Files) => Promise<{ balance: string; complete: boolean; amounts: (bigint|null)[] }> };
const root = new URL('../web/', import.meta.url);
const { createSubjectHandler } = await import(new URL('subject-api.mjs', root).href);
await import(new URL('assets/intake.js', root).href);
const view = (globalThis as unknown as { Spec2ShipSubjectIntake: View }).Spec2ShipSubjectIntake;
const context = { window: {} as { intakeSamples: Record<'address'|'identity', Files> } };
runInNewContext(await readFile(new URL('resources/release/intake-samples.js', root), 'utf8'), context);
const { address, identity } = context.window.intakeSamples;
const query = { address: JSON.parse(address.reportText).subject.value, height: JSON.parse(address.reportText).throughHeight };

class Reply extends EventEmitter {
  code = 0;
  body = '';
  writeHead(code: number) { this.code = code; }
  end(body: string) { this.body = body; }
}
async function invoke(handler: (req: unknown, res: Reply) => Promise<void>, method: string, body = {}, headers = {}) {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method, headers: {
    host: 'localhost:4188', 'content-type': 'application/json', ...headers,
  } });
  const res = new Reply();
  await handler(req, res);
  return { code: res.code, json: JSON.parse(res.body) };
}

test('replays both actual sample pairs, distinguishes complete zero from an unavailable account', async () => {
  assert.equal((await view.validate(identity)).balance, '3,989,812 umec');
  assert.deepEqual((await view.validate(address)).amounts, [0n]);
  await assert.rejects(view.validate({ ...identity, evidenceText: address.evidenceText }), /SHA-256/);
  const evidence = JSON.parse(address.evidenceText);
  const report = JSON.parse(address.reportText);
  evidence.bank[0].complete = false;
  evidence.bank[0].pages[0].http = 404;
  const evidenceText = JSON.stringify(evidence);
  report.sources[0].sha256 = createHash('sha256').update(evidenceText).digest('hex');
  const files = () => ({ evidenceText, reportText: JSON.stringify(report) });
  await assert.rejects(view.validate(files()), /复算不一致/);
  report.claims[0].outcome = '金额待核';
  report.claims[0].status = 'missing';
  assert.deepEqual((await view.validate(files())).amounts, [null]);
});

test('local gateway exposes host only, rejects disabled collection and validates fixed-node inputs', async () => {
  const offline = createSubjectHandler({ node: '' });
  assert.deepEqual((await invoke(offline, 'GET')).json, { enabled: false, nodeHost: null });
  assert.equal((await invoke(offline, 'POST', query)).code, 503);
  const enabled = createSubjectHandler({ node: 'https://node.example:9800/secret-path' });
  assert.deepEqual((await invoke(enabled, 'GET')).json, { enabled: true, nodeHost: 'node.example:9800' });
  assert.equal((await invoke(enabled, 'POST', { ...query, node:'http://foo' })).code, 400);
  assert.equal((await invoke(enabled, 'GET', {}, {host:'unrelated.example'})).code, 403);
  assert.equal((await invoke(enabled, 'POST', query, { origin:'https://external.invalid' })).code, 403);
  assert.equal((await invoke(enabled, 'POST', query, { 'content-length':'3000' })).code, 413);
  assert.equal((await invoke(enabled, 'POST', { address:'bad', height:1 })).code, 400);
  assert.throws(() => createSubjectHandler({ node:'https://user:credential@node.example' }), /credentials/);
});

test('configured endpoint returns a replayable historical report from the selected account', async () => {
  const source = JSON.parse(address.evidenceText);
  const node = 'https://node.example';
  const request = async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).origin, node);
    assert.ok(init.signal);
    if (url.includes('/blocks/')) return Response.json({ block:{header:{height:String(query.height),chain_id:source.network,time:source.anchor.time}},block_id:{hash: source.anchor.blockHash} });
    return Response.json({ balances:[],pagination:{next_key:null} }, {headers:{'x-cosmos-block-height':String(query.height)}});
  };
  const result = await invoke(createSubjectHandler({node,request}), 'POST', query);
  assert.equal(result.code, 200);
  assert.equal((await view.validate(result.json)).balance, '0 umec');
});

test('a busy or unavailable gateway releases capacity on timeout', async () => {
  const handler = createSubjectHandler({ node:'https://node.example', maxConcurrent:1, timeoutMs:20, request: () => new Promise(() => {}) });
  const first = invoke(handler, 'POST', query);
  assert.equal((await invoke(handler,'POST',query)).code, 429);
  assert.equal((await first).code, 504);
  assert.equal((await invoke(handler,'POST',query)).code, 504);
});
