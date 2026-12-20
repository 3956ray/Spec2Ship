import { collectSubject } from '../scripts/collect-subject.mjs';

const BAD_INPUT = /Invalid ME|Invalid ME ID|positive historical|exactly one/;

function send(res, status, value) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(value));
}

async function queryFrom(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw Error('media');
  if (Number(req.headers['content-length']) > 2048) throw Error('size');
  const origin = req.headers.origin;
  if (origin && !['http://' + req.headers.host, 'https://' + req.headers.host].includes(origin)) throw Error('origin');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += Buffer.byteLength(chunk);
    if (length > 2048) throw Error('size');
    chunks.push(Buffer.from(chunk));
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Error('input'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('input');
  return body;
}

/** A fixed upstream and bounded request lifetime for loopback read-only operations. */
export function createReadOnlyHandler({ node = process.env.SPEC2SHIP_ME_NODE, maxConcurrent = 2, timeoutMs = 30_000, request = fetch, remember },
    { collect, validate, capabilities = {}, invalidInput, unavailable }) {
  let nodeHost = null;
  if (node) {
    const url = new URL(node);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw Error('SPEC2SHIP_ME_NODE requires an HTTP(S) gateway without credentials, query or fragment');
    }
    nodeHost = url.host;
  }
  let active = 0;
  return async (req, res) => {
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/i.test(req.headers.host ?? '')) {
      return send(res, 403, { error: '请使用本机工作台地址。' });
    }
    if (req.method === 'GET') return send(res, 200, { enabled: Boolean(node), nodeHost, ...capabilities });
    if (req.method !== 'POST') return send(res, 405, { error: '请选择查询或服务状态接口。' });
    if (!node) return send(res, 503, { error: '本机尚未配置 ME Hub 节点。可查看样本或导入本地文件。' });
    if (active >= maxConcurrent) return send(res, 429, { error: '节点查询繁忙，请稍后重试。' });
    active++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const stop = () => controller.abort();
    res.once('close', stop);
    const deadline = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(Error('deadline')), { once:true }));
    try {
      const input = await Promise.race([queryFrom(req), deadline]);
      validate(input);
      const result = await Promise.race([collect({ ...input, node, signal:controller.signal, request: (url, init) =>
        request(url, { ...init, signal: AbortSignal.any([controller.signal, init.signal]) }) }), deadline]);
      send(res, 200, { ...remember?.(result), reportText: JSON.stringify(result.report, null, 2) + '\n', evidenceText: result.evidence.toString('utf8') });
    } catch (error) {
      const reason = error.message;
      if (reason === 'origin') send(res, 403, { error: '请从同一工作台发起查询。' });
      else if (reason === 'deadline' || controller.signal.aborted) send(res, 504, { error: '节点查询超时，尚未生成报告。' });
      else if (reason === 'size') send(res, 413, { error: '请求内容过长。' });
      else if (reason === 'media') send(res, 415, { error: '查询需要 JSON 请求。' });
      else if (reason === 'input' || BAD_INPUT.test(reason)) send(res, 400, { error: invalidInput });
      else send(res, 502, { error: unavailable });
    } finally {
      clearTimeout(timer);
      res.off('close', stop);
      active--;
    }
  };
}

function validateSubject(body) {
  const fields = Object.keys(body);
  if (fields.length !== 2 || !fields.includes('height') || !Number.isSafeInteger(body.height) || body.height < 1) throw Error('input');
  const property = fields.find(name => name !== 'height');
  if (!['address','meId'].includes(property) || typeof body[property] !== 'string' || !body[property]) throw Error('input');
}

export function createSubjectHandler(settings = {}) {
  return createReadOnlyHandler(settings, { collect:collectSubject, validate:validateSubject,
    invalidInput:'请输入有效的 ME 地址或 ME ID，以及正整数区块高度。',
    unavailable:'当前节点未能提供该高度可复核的区块、登记或余额分页。请检查高度和历史节点。' });
}
