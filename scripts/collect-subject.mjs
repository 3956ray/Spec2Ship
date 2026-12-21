import { createHash } from 'node:crypto';
import { mkdir, writeFile, rename, unlink, rmdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const help = `Collect a read-only, fixed-height ME Hub subject report
  node scripts/collect-subject.mjs --node <Cosmos REST base URL> --height <block> (--address <me1…> | --me-id <DID>) --out <new directory>
The report covers native bank balances of the supplied address or the active ME ID's registered accounts.
An HTTP failure is recorded as missing. Invalid pagination, height or identity stops collection.
Outputs report.json and evidence/subject.json. Sign report.json using its embedded id.`;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export function validateAddress(value) {
  if (!/^me1[023456789acdefghjklmnpqrstuvwxyz]{6,84}$/.test(value)) throw Error('Invalid ME address format');
  // Bech32 checksum includes the HRP even for the same account bytes on another chain.
  const alphabet = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  const data = Array.from(value.slice(3), char => alphabet.indexOf(char));
  const generators = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let checksum = 1;
  for (const digit of [3, 3, 0, 13, 5, ...data]) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ digit;
    for (let bit = 0; bit < generators.length; bit++) if ((top >>> bit) & 1) checksum ^= generators[bit];
  }
  const validSize = data.length === 38 || (data.length === 58 && (data[51] & 15) === 0);
  if (checksum !== 1 || !validSize) throw Error('Invalid ME account address checksum or size');
  return value;
}

export function parseBase(base) {
  const url = new URL(base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw Error('Use a Cosmos REST HTTP(S) base URL without embedded credentials, query or fragment');
  }
  return url.href.replace(/\/$/, '');
}

function makeReader(base, height, request) {
  return async (route, pinHeight) => {
    const response = await request(base + route, {
      headers: pinHeight ? { 'x-cosmos-block-height': String(height) } : {},
      signal: AbortSignal.timeout(20_000), redirect: 'error',
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    const metadata = { route, http: response.status, responseSha256: hash(bytes) };
    if (pinHeight) {
      const fields = ['grpc-metadata-x-cosmos-block-height', 'x-cosmos-block-height'];
      const values = fields.map(field => response.headers.get(field)).filter(value => value !== null);
      metadata.requestedHeight = height;
      metadata.servedHeight = values[0] ?? null;
      if (response.ok && (!values.length || !values.every(value => value === String(height)))) {
        throw Error('Historical height missing or inconsistent for ' + route.split('?')[0]);
      }
    }
    // Error payloads can include private diagnostics. Retain only their status and digest.
    return { metadata, body: response.ok ? JSON.parse(bytes.toString('utf8')) : null };
  };
}

async function readBank(reader, address) {
  const pages = [];
  const seenCursors = new Set();
  const balances = new Map();
  let cursor = '';
  do {
    const query = new URLSearchParams({ 'pagination.limit': '100' });
    if (cursor) query.set('pagination.key', cursor);
    const { metadata, body } = await reader('/cosmos/bank/v1beta1/balances/' + address + '?' + query, true);
    if (!body) {
      pages.push(metadata);
      return { address, complete: false, reason: 'Bank endpoint HTTP ' + metadata.http, pages };
    }
    if (!Array.isArray(body.balances) || !body.pagination || !Object.hasOwn(body.pagination, 'next_key')) {
      throw Error('Bank response has no verifiable terminal cursor');
    }
    const coins = body.balances.map(({ amount, denom }) => {
      if (typeof denom !== 'string' || !denom || typeof amount !== 'string' || !/^\d+$/.test(amount) || balances.has(denom)) {
        throw Error('Invalid or repeated bank balance');
      }
      balances.set(denom, amount);
      return { denom, amount };
    });
    cursor = body.pagination.next_key;
    if (cursor !== null && typeof cursor !== 'string') throw Error('Invalid bank cursor');
    if (cursor && seenCursors.has(cursor)) throw Error('Repeated bank pagination cursor');
    seenCursors.add(cursor);
    pages.push({ ...metadata, coins, nextKey: cursor });
  } while (cursor);
  return { address, complete: true, balances: Object.fromEntries(balances), pages };
}

function resolveBinding(body, did) {
  const info = body?.info ?? body?.did;
  if (!info || typeof info !== 'object' || info.did !== did || info.status !== 'DID_STATUS_ACTIVE') {
    throw Error('ME ID is missing, inactive or mismatched at the requested height');
  }
  const main = validateAddress(info.address);
  if (typeof info.sub_account !== 'string') throw Error('Incomplete ME ID account list');
  const sub = info.sub_account ? validateAddress(info.sub_account) : null;
  if (main === sub) throw Error('ME ID returned duplicate registered addresses');
  return { did, main, sub, status: info.status };
}

export async function collectSubject({ node, height, address, meId, request = fetch }) {
  if (!Number.isSafeInteger(height) || height < 1) throw Error('A positive historical block height is required');
  if (Boolean(address) === Boolean(meId)) throw Error('Specify exactly one of --address or --me-id');
  if (address) validateAddress(address);
  if (meId && !/^\d{1,32}$/.test(meId)) throw Error('Invalid ME ID');
  const base = parseBase(node);
  const read = makeReader(base, height, request);
  const { metadata, body } = await read('/cosmos/base/tendermint/v1beta1/blocks/' + height, false);
  const header = body?.block?.header;
  const network = header?.chain_id;
  if (!['me-chain', 'mechain_400-1'].includes(network) || String(header.height) !== String(height) ||
      !body.block_id?.hash || !Number.isFinite(Date.parse(header.time))) {
    throw Error('Could not confirm requested ME Hub network, block hash, height and time');
  }
  const evidence = { sourceOrigin: new URL(base).origin, network, anchor: {
    ...metadata, height, blockHash: body.block_id.hash, time: header.time,
  } };
  let addresses = [address];
  if (meId) {
    const identity = await read('/metaearth/did/didInfo?did=' + encodeURIComponent(meId), true);
    const binding = resolveBinding(identity.body, meId);
    evidence.binding = { ...identity.metadata, ...binding };
    addresses = [binding.main, binding.sub].filter(Boolean);
  }
  evidence.bank = await Promise.all(addresses.map(account => readBank(read, account)));
  const subject = meId ? { kind: 'me-id', value: meId } : { kind: 'address', value: address };
  const counts = evidence.bank.filter(bank => bank.complete).length;
  const complete = counts === addresses.length;
  const totals = new Map();
  for (const bank of evidence.bank.filter(entry => entry.complete)) {
    for (const [denom, amount] of Object.entries(bank.balances)) totals.set(denom, (totals.get(denom) ?? 0n) + BigInt(amount));
  }
  const amount = complete ? (totals.get('umec') ?? 0n).toLocaleString('en-US') + ' umec' : '金额待核';
  const recordedEvidence = jsonBytes(evidence);
  const claims = [];
  if (meId) claims.push({ label: 'ME ID 生效登记', outcome: addresses.length + ' 个登记地址', status: 'verified', category: 'identity',
    detail: '在截止区块读取的主地址和可选子地址。已登记地址清单见证据档。', evidence: ['subject'] });
  claims.push({ label: '原生银行余额', outcome: amount, status: complete ? 'verified' : 'missing', category: 'funds',
    detail: '完整分页 ' + counts + ' / ' + addresses.length + ' 个地址。报告金额以 umec 列示，其他银行资产按原币种列入证据。', evidence: ['subject'] });
  claims.push({ label: '委托履约', outcome: '暂不评级', status: 'missing', category: 'scope',
    detail: '本次读取仅覆盖截止高度的原生银行余额。任务指令、执行回执与有效授权尚待取得。', evidence: ['subject'] });
  const id = 'scope-' + hash(network + '/' + subject.kind + '/' + subject.value).slice(0, 24);
  const report = { schemaVersion: 1, id, title: meId ? 'ME ID 登记地址余额核验' : '单地址原生余额核验',
    kind: network === 'me-chain' ? 'mainnet' : 'testnet', subject, identifiers: [subject.value], chainId: network,
    network, throughHeight: height, cutoffTime: header.time, ruleVersion: 'me-hub-bank/1.0',
    scope: '按指定高度查询单节点 Cosmos REST 的银行模块。', summary: '原生银行余额：' + amount + '。',
    claims, sources: [{ id: 'subject', label: '区块与分页查询记录', url: 'evidence/subject.json', sha256: hash(recordedEvidence) }],
    limitations: ['单节点观测，独立状态证明待核。', '质押、合约代币、协议负债、链下资产和客户委托不在本次采集范围。'] };
  return { evidence: recordedEvidence, report };
}

export async function publishDirectory(output, collection, evidenceName = 'subject.json') {
  const destination = resolve(output);
  await mkdir(dirname(destination), { recursive: true });
  // Exclusive reservation prevents two collectors from mixing source bytes and report metadata.
  await mkdir(destination, { mode: 0o700 });
  const sourceDir = join(destination, 'evidence');
  const evidencePath = join(sourceDir, evidenceName);
  const pending = join(destination, '.report.pending');
  try {
    await mkdir(sourceDir, { mode: 0o700 });
    await writeFile(evidencePath, collection.evidence, { flag: 'wx', mode: 0o600 });
    await writeFile(pending, jsonBytes(collection.report), { flag: 'wx', mode: 0o600 });
    await rename(pending, join(destination, 'report.json'));
  } catch (error) {
    for (const path of [pending, evidencePath]) await unlink(path).catch(() => {});
    for (const path of [sourceDir, destination]) await rmdir(path).catch(() => {});
    throw error;
  }
}

async function run() {
  const { values } = parseArgs({ options: {
    node: { type: 'string' }, height: { type: 'string' }, address: { type: 'string' },
    'me-id': { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) return console.log(help);
  if (!values.node || !values.out) throw Error(help);
  const collection = await collectSubject({ node: values.node, height: Number(values.height), address: values.address, meId: values['me-id'] });
  await publishDirectory(values.out, collection);
  console.log(JSON.stringify({ reportId: collection.report.id, network: collection.report.network,
    throughHeight: collection.report.throughHeight, report: resolve(values.out, 'report.json'), summary: collection.report.summary }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  run().catch(error => { console.error(error.message); process.exitCode = 1; });
}
