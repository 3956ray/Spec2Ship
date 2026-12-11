import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

const { collectSubject } = await import(new URL('../scripts/collect-subject.mjs', import.meta.url).href);
const address = 'me1shyyxv3rj8cjrjxre5dee5d00ac6cfdn8h0uex';
const child = 'me1lgvc04s6fe8w5eys67vtrffl93em0guhp82ym5';
const height = 16477053;
const base = { node: 'https://example.invalid/research-node', height };
const target = { node: base.node, height, address };
const did = '2609049394781';
const pinned = { 'grpc-metadata-x-cosmos-block-height': String(height) };
const header = { chain_id: 'me-chain', height: String(height), time: '2026-12-10T03:01:26Z' };
const block = { block: { header }, block_id: { hash: 'cF7D1y16HWEHc0l13/46/L7cN+vBq9KVJLRuKxaBCbg=' } };

function respond(body: unknown, status = 200, headers: Record<string, string> = pinned) {
  return new Response(JSON.stringify(body), { status, headers });
}
function bank(balances: { denom: string; amount: string }[], next: string | null = null) {
  return { balances, pagination: { next_key: next } };
}

test('paginates an arbitrary address through the terminal cursor and binds the evidence digest', async () => {
  const routes: string[] = [];
  const request = async (url: string, init: RequestInit) => {
    const route = new URL(url);
    routes.push(route.pathname);
    if (route.pathname.includes('/blocks/')) return respond(block);
    assert.equal(new Headers(init.headers).get('x-cosmos-block-height'), String(height));
    return route.searchParams.has('pagination.key')
      ? respond(bank([{ denom: 'umec', amount: '9007199254740993' }]))
      : respond(bank([{ denom: 'other', amount: '10' }], '+P/='));
  };
  const { report, evidence } = await collectSubject({ ...target, request });
  assert.equal(routes.length, 3);
  assert.equal(report.claims[0].outcome, '9,007,199,254,740,993 umec');
  assert.equal(report.sources[0].sha256, createHash('sha256').update(evidence).digest('hex'));
  assert.equal(JSON.parse(evidence).bank[0].pages[1].nextKey, null);
});

test('ME ID uses only confirmed registered accounts; missing bank response is not aggregated as zero', async () => {
  const request = async (url: string) => {
    if (url.includes('/blocks/')) return respond(block);
    if (url.includes('/didInfo')) return respond({ info: { did, address, sub_account: child, status: 'DID_STATUS_ACTIVE', regionId: 'not retained' } });
    return url.includes(child) ? respond({ message: 'unavailable' }, 404) : respond(bank([]));
  };
  const { report, evidence } = await collectSubject({ ...base, meId: did, request });
  const records = JSON.parse(evidence);
  assert.equal(report.claims[1].status, 'missing');
  assert.equal(report.claims[1].outcome, '金额待核');
  assert.equal(records.bank.length, 2);
  assert.equal(records.bank[1].complete, false);
  assert.ok(!evidence.toString().includes('not retained'));
  const single = await collectSubject({ ...target, request });
  assert.equal(single.report.claims[0].outcome, '0 umec');
});

test('wrong networks, unpinned heights, loops and truncated pagination prevent issuance', async () => {
  const cases = [
    respond(bank([]), 200, {}),
    respond(bank([]), 200, { ...pinned, 'x-cosmos-block-height': String(height + 1) }),
    respond(bank([], 'repeat')),
    respond({ balances: [] }),
  ];
  for (const testCase of cases) {
    await assert.rejects(collectSubject({ ...target,
      request: async (url: string) => url.includes('/blocks/') ? respond(block) : testCase.clone() }));
  }
  await assert.rejects(collectSubject({ ...target, request: async () =>
    respond({ ...block, block: { header: { ...header, chain_id: 'other-chain' } } }) }), /ME Hub/);
});

test('missing or inconsistent registration and malformed inputs cannot create a subject report', async () => {
  for (const info of [
    { did, address, sub_account: address, status: 'DID_STATUS_ACTIVE' },
    { did, address, sub_account: '', status: 'INACTIVE' },
    { did: '42', address, sub_account: '', status: 'DID_STATUS_ACTIVE' },
  ]) {
    await assert.rejects(collectSubject({ ...base, meId: did,
      request: async (url: string) => url.includes('/blocks/') ? respond(block) : respond({ info }) }));
  }
  await assert.rejects(collectSubject({ ...target, address: address.slice(0, -1) + 'p' }), /checksum/);
  await assert.rejects(collectSubject({ ...target, meId: did }), /exactly one/);
  await assert.rejects(collectSubject({ ...target, node: 'https://user:secret@example.invalid' }), /credentials/);
});
