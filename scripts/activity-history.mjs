// Discover candidates only. An index hit never establishes a business role or success.
const selectors = [
  'message.sender', 'transfer.sender', 'transfer.recipient', 'coin_spent.spender',
  'coin_received.receiver', 'execute._contract_address', 'wasm._contract_address',
];
const PAGE_SIZE = 10;

export function checkDates({fromDate, throughDate}) {
  for (const day of [fromDate,throughDate]) {
    if (day === undefined) continue;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0,10) !== day) throw Error('input');
  }
  if (fromDate && throughDate && fromDate > throughDate) throw Error('input');
}

export function inPeriod(time, {fromDate,throughDate}) {
  const date = new Date(time).toISOString().slice(0,10);
  return (!fromDate || date >= fromDate) && (!throughDate || date <= throughDate);
}

async function captureHead(read) {
  const {body,source} = await read('/cosmos/base/tendermint/v1beta1/blocks/latest');
  const header = body.block?.header;
  const height = Number(header?.height);
  if (!['me-chain','mechain_400-1'].includes(header?.chain_id) || !Number.isSafeInteger(height) ||
      height < 1 || !Number.isFinite(Date.parse(header.time))) throw Error('Invalid snapshot');
  return {network:header.chain_id, height, time:header.time, source};
}

export async function discoverHistory(read, address, period, signal, options = {}) {
  checkDates(period);
  const snapshot=options.snapshot ?? await captureHead(read);
  const {height}=snapshot;
  const candidates = new Map();
  const indexes = [];
  for (const key of options.selectors ?? selectors) {
    const index = {key,pages:[],complete:false};
    indexes.push(index);
    const seen = new Set();
    let previous = 0;
    let offset = 0;
    let size = PAGE_SIZE;
    let page = 1;
    for (;;) {
      signal?.throwIfAborted();
      const query = new URLSearchParams({events:key + "='" + address + "'",order_by:'ORDER_BY_ASC',
        page:String(page),limit:String(size),'pagination.limit':String(size),
        'pagination.offset':String(offset)});
      let result;
      try {
        result = await read('/cosmos/tx/v1beta1/txs?' + query);
      } catch (error) {
        signal?.throwIfAborted();
        if(error?.code==='RETRY_WHOLE_SCAN')throw error;
        // A legacy message can prevent the node from returning its entire page.
        if (error.code === 'UNDECODABLE_TX') {
          if (size > 1) {
            size = 1;
            page = offset + 1;
            continue;
          }
          index.unreadable ??= [];
          index.unreadable.push({offset,source:error.source});
          offset++;
          page++;
          if (offset < (index.total ?? PAGE_SIZE)) continue;
          index.gap = '旧版消息无法解码';
          break;
        }
        index.gap = '索引读取失败';
        break;
      }
      const rows = result.body.tx_responses;
      const count = result.body.total ?? result.body.pagination?.total;
      const total = typeof count === 'number' || (typeof count === 'string' && /^\d+$/.test(count)) ? Number(count) : NaN;
      index.pages.push({...result.source, count:rows?.length});
      if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < offset + rows.length ||
          (index.total !== undefined && total !== index.total)) {
        index.gap = '分页总数缺失或变化';
        break;
      }
      index.total = total;
      for (const row of rows) {
        const h = Number(row.height), hash = row.txhash;
        if (!Number.isSafeInteger(h) || h < 1 || h < previous || !/^[A-F0-9]{64}$/.test(hash) ||
            seen.has(hash) || !Number.isFinite(Date.parse(row.timestamp))) {
          index.gap = '索引重复、乱序或记录不全';
          break;
        }
        seen.add(hash);
        previous = h;
        if (h > height || !inPeriod(row.timestamp,period)) continue;
        if (candidates.has(hash) && candidates.get(hash) !== h) throw Error('Inconsistent transaction heights');
        candidates.set(hash,h);
      }
      if (index.gap) break;
      offset += rows.length;
      page++;
      if (offset === total) {
        if (index.unreadable) index.gap = '旧版消息无法解码';
        else index.complete = true;
        break;
      }
      if (rows.length === 0) { index.gap='索引缺页'; break; }
      if (size === 1 && offset % PAGE_SIZE === 0) {
        size = PAGE_SIZE;
        page = offset / size + 1;
      }
    }
  }
  if (!indexes.some(i => i.pages.length && (i.complete || i.total > 0))) throw Error('No historical index');
  const byHeight = new Map();
  for (const [hash,h] of candidates) {
    if (!byHeight.has(h)) byHeight.set(h,[]);
    byHeight.get(h).push(hash);
  }
  return {snapshot,indexes,byHeight};
}
