import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validateAddress, parseBase, publishDirectory } from './collect-subject.mjs';
import { topLevelMessages } from '../src/passport/hub-wire.mjs';
import { matchMessage } from '../src/passport/window-activity.mjs';

import { discoverHistory, inPeriod } from './activity-history.mjs';

export const MAX_BLOCKS = 30;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytesOf = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
function assert(test, detail) { if (!test) throw Error(detail); }
function binary(value, expectedLength) {
  assert(typeof value === 'string' && value.length > 0, 'Missing block bytes');
  const bytes = Buffer.from(value,'base64');
  assert(bytes.toString('base64') === value && (!expectedLength || bytes.length === expectedLength), 'Invalid block bytes');
  return bytes;
}
export function reader(node, request) {
  return async route => {
    const response = await request(node + route, {redirect:'error',signal:AbortSignal.timeout(20_000)});
    assert(response.ok || response.status === 500, 'Node read failed: HTTP ' + response.status);
    const chunks=[];
    let length=0;
    for await (const chunk of response.body) {
      length += chunk.length;
      assert(length <= 16_000_000, 'Node reply exceeds supported size');
      chunks.push(Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);
    const source = {route,http:response.status,responseSha256:sha(bytes)};
    const text = bytes.toString('utf8');
    if (!response.ok) {
      const error = Error('Node read failed: HTTP ' + response.status);
      if (text.includes('unable to resolve type URL')) Object.assign(error,{code:'UNDECODABLE_TX',source});
      throw error;
    }
    return {body:JSON.parse(text), source};
  };
}

function indexLogs(logs, messageCount) {
  assert(Array.isArray(logs), 'Malformed receipt logs');
  const byIndex=new Map();
  for (const log of logs) {
    const i=log.msg_index;
    assert(Number.isSafeInteger(i) && i >= 0 && i < messageCount && !byIndex.has(i) &&
      Array.isArray(log.events), 'Ambiguous per-message receipt');
    byIndex.set(i,log.events);
  }
  return byIndex;
}

// Module events can mention an address without making it the initiator.
function eventReference(address, events) {
  const references = events.filter(e => e.attributes?.some(a => a.value === address));
  if (!references.length) return null;
  return {row:{category:'unclassified',action:'回执提及地址',roles:['事件关联，角色待核'],outcome:'unknown',amounts:[]},
    evidence:{references}};
}

export async function scanBlock(read, address, height, onMatch) {
  const {body,source} = await read('/cosmos/base/tendermint/v1beta1/blocks/' + height);
  const {header,data} = body.block ?? {};
  assert(['me-chain','mechain_400-1'].includes(header?.chain_id) && header.height === String(height) &&
    Number.isFinite(Date.parse(header.time)) && Array.isArray(data?.txs), 'Block network, height or body mismatch');
  const blockHash = binary(body.block_id.hash,32).toString('hex').toUpperCase();
  const parentHash = height === 1 && !header.last_block_id?.hash ? null : binary(header.last_block_id?.hash,32).toString('hex').toUpperCase();
  const transactions = data.txs.map(encoded => {
    const raw=binary(encoded);
    return {hash:sha(raw).toUpperCase(),messages:topLevelMessages(raw)};
  });
  const byHash = new Map(transactions.map(tx => [tx.hash,tx]));
  assert(transactions.length === byHash.size, 'Duplicate block transaction');
  const observed = new Set(), pages=[], activities=[], matchedEvidence=[];
  while (observed.size < transactions.length) {
    const q=new URLSearchParams({events:'tx.height=' + height, page:String(pages.length+1), limit:'10',
      'pagination.limit':'10','pagination.offset':String(observed.size)});
    const page=await read('/cosmos/tx/v1beta1/txs?' + q);
    const receipts=page.body.tx_responses;
    assert(Array.isArray(receipts) && receipts.length > 0, 'Missing receipt page');
    pages.push(page.source);
    for (const receipt of receipts) {
      const hash=receipt.txhash, tx=byHash.get(hash);
      assert(tx && !observed.has(hash) && receipt.height === String(height), 'Receipt is duplicate or absent from block');
      observed.add(hash);
      const messages = receipt.tx?.body?.messages;
      assert(Array.isArray(messages) && tx.messages.length === messages.length && Number.isSafeInteger(receipt.code) &&
        receipt.code >= 0, 'Receipt message count or code mismatch');
      const logs=indexLogs(receipt.logs ?? [],messages.length);
      for (const [index,message] of messages.entries()) {
        const raw=tx.messages[index];
        const events = logs.get(index) ?? [];
        const matched = matchMessage({address,raw,message,events,code:receipt.code,messagesInTx:messages.length})
          ?? eventReference(address, events);
        if (!matched) continue;
        const key={height,txHash:hash,messageIndex:index,messageType:raw.type};
        if (onMatch) {
          const position=transactions.indexOf(tx);
          onMatch({...key,position,tx:data.txs[position],message,events,code:receipt.code,
            error:receipt.code ? String(receipt.raw_log ?? '').slice(0,500) : ''});
        }
        activities.push({...key,...matched.row});
        matchedEvidence.push({...key,payloadSha256:sha(raw.bytes),code:receipt.code,...matched.evidence});
      }
    }
  }
  const manifest = transactions.map(tx => ({hash:tx.hash, messageTypes:tx.messages.map(message => message.type)}));
  return {network:header.chain_id, height, time:header.time, blockHash, parentHash, source, pages, manifest, activities,matchedEvidence};
}

export async function collectActivity({node,address,fromHeight,throughHeight,fromDate,throughDate,request=fetch,signal,onMatch,snapshot}) {
  validateAddress(address);
  const indexed = fromHeight === undefined && throughHeight === undefined;
  if (!indexed && (fromDate !== undefined || throughDate !== undefined || !Number.isSafeInteger(fromHeight) ||
    !Number.isSafeInteger(throughHeight) || fromHeight < 1 || throughHeight < fromHeight ||
    throughHeight - fromHeight >= MAX_BLOCKS)) throw Error('Invalid activity range');
  const base=parseBase(node), read=reader(base,request);
  const period = {fromDate,throughDate};
  const history = indexed ? await discoverHistory(read,address,period,signal,{snapshot}) : null;
  if (history) { fromHeight=1; throughHeight=history.snapshot.height; }
  const heights = history ? [...history.byHeight.keys()].sort((a,b)=>a-b)
    : Array.from({length:throughHeight-fromHeight+1},(_,i)=>fromHeight+i);
  const blocks=[], hashes=new Set(), activities=[], matches=[], missingHeights=[], unresolved=[];
  let messagesRead=0;
  for (const height of heights) {
    signal?.throwIfAborted();
    let result;
    try {
      result=await scanBlock(read,address,height,onMatch);
    } catch (error) {
      if (!history || !/^Node read failed|^Missing receipt page|^fetch failed|^Timeout/.test(error.message)) throw error;
      missingHeights.push(height);
      continue;
    }
    const {activities:rows,matchedEvidence,...block}=result;
    const previous=blocks.at(-1);
    if (history) {
      assert(block.network===history.snapshot.network && inPeriod(block.time,period), 'Index and block disagree');
      for (const hash of history.byHeight.get(height)) {
        assert(block.manifest.some(tx=>tx.hash===hash),'Indexed transaction missing from block');
        if (!rows.some(row=>row.txHash===hash)) unresolved.push({height,txHash:hash});
      }
    }
    assert(!previous || (block.network===previous.network &&
      (previous.height+1!==height || block.parentHash===previous.blockHash)), 'Block parent hash mismatch');
    for (const tx of block.manifest) {
      assert(!hashes.has(tx.hash), 'Repeated transaction across blocks');
      hashes.add(tx.hash);
      messagesRead += tx.messageTypes.length;
    }
    blocks.push(block);
    activities.push(...rows);
    matches.push(...matchedEvidence);
  }
  const network=history?.snapshot.network ?? blocks[0].network;
  const gaps=history?.indexes.filter(item=>!item.complete).map(item=>item.key) ?? [];
  const partial=Boolean(gaps.length || missingHeights.length || unresolved.length);
  const mode=history ? 'index' : 'blocks';
  const coverage={mode,fromHeight,throughHeight,...period,blocksRead:blocks.length,transactionsRead:hashes.size,messagesRead,
    matchedTransactions:new Set(activities.map(row=>row.txHash)).size,matchedMessages:activities.length,
    confirmedOutputs:activities.reduce((n,row)=>n+(row.category==='funds' && row.outcome==='confirmed' ? row.outputs?.length ?? 1 : 0),0),
    partial,gaps,missingHeights,unresolved};
  const discovery = history && {snapshot:history.snapshot,indexes:history.indexes,candidates:[...history.byHeight]};
  const evidence=bytesOf({network,address,sourceOrigin:new URL(base).origin,discovery,coverage,blocks,matches});
  const summary=(partial?'部分结果。':'') + (indexed?'历史索引命中区块复核':'连续区块复核') +
    '，已读 ' + blocks.length + ' 块，匹配 ' + activities.length + ' 条消息。';
  const limitations=['单节点观测，独立共识证明待核。','未覆盖所有合约内部调用、跨链行为及未解码角色。事件提及不代表主动操作。',
    '确认仅限链上动作。未判断客户身份、履约、合法性或信用。'];
  if (indexed) limitations.unshift('按索引发现候选，未逐块扫描全链。节点裁剪、未建索引或未发事件可能漏项。零命中不能证明无行为。');
  const unreadable = history?.indexes.reduce((sum,i)=>sum+(i.unreadable?.length ?? 0),0);
  if (unreadable) limitations.unshift('单条重试后仍有 ' + unreadable + ' 个索引位置无法解码。多个索引可能指向同一交易，位置数不代表漏查交易数。');
  if (partial) limitations.unshift('结果不完整。索引缺口 ' + (gaps.join('、') || '无') + '，缺失区块 ' +
    missingHeights.length + ' 个，未能关联的候选交易 ' + unresolved.length + ' 笔。');
  return {evidence,report:{schemaVersion:1,id:'activity-' + sha(evidence).slice(0,24),
    kind:network === 'me-chain' ? 'mainnet':'testnet',title:'地址行为核验',subject:{kind:'address',value:address},identifiers:[address],
    network,chainId:network,throughHeight,cutoffTime:history?.snapshot.time ?? blocks.at(-1).time,ruleVersion:'me-hub-activity/2.1',
    scope:indexed?'ME Hub 地址事件索引与命中区块回执。':'连续区块内的 Cosmos 消息与逐消息回执。',summary,coverage,activities,
    claims:[{label:'实际读取',outcome:blocks.length + ' 个区块',status:partial?'missing':'verified',category:'scope',detail:summary,evidence:['activity']}],
    sources:[{id:'activity',label:'区块清单、交易摘要及逐消息回执字段',url:'evidence/activity.json',sha256:sha(evidence)}],
    limitations}};
}

async function main() {
  const {values} = parseArgs({options:{node:{type:'string'},address:{type:'string'},from:{type:'string'},through:{type:'string'},
    'from-date':{type:'string'},'through-date':{type:'string'},out:{type:'string'},help:{type:'boolean'}}});
  const usage='node scripts/collect-activity.mjs --node <Cosmos REST> --address <me1…> --out <new directory> [--from-date YYYY-MM-DD] [--through-date YYYY-MM-DD] or [--from <height> --through <height>] (1–30 blocks)';
  if (values.help) return console.log(usage);
  if (!values.node || !values.address || !values.out) throw Error(usage);
  const result=await collectActivity({node:values.node,address:values.address,fromDate:values['from-date'],
    throughDate:values['through-date'],fromHeight:values.from===undefined?undefined:Number(values.from),
    throughHeight:values.through===undefined?undefined:Number(values.through)});
  await publishDirectory(values.out,result,'activity.json');
  console.log(JSON.stringify({out:resolve(values.out),...result.report.coverage}));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{console.error(error.message);process.exitCode=1});
}
