import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validateAddress, parseBase, publishDirectory } from './collect-subject.mjs';
import { topLevelMessages } from '../src/passport/hub-wire.mjs';
import { matchMessage } from '../src/passport/window-activity.mjs';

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
function reader(node, request) {
  return async route => {
    const response = await request(node + route, {redirect:'error',signal:AbortSignal.timeout(20_000)});
    assert(response.ok, 'Node read failed: HTTP ' + response.status);
    const chunks=[];
    let length=0;
    for await (const chunk of response.body) {
      length += chunk.length;
      assert(length <= 16_000_000, 'Node reply exceeds supported size');
      chunks.push(Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);
    return {body:JSON.parse(bytes.toString('utf8')), source:{route,http:response.status,responseSha256:sha(bytes)}};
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

async function scanBlock(read, address, height) {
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
    const q=new URLSearchParams({events:'tx.height=' + height,'pagination.limit':'100','pagination.offset':String(observed.size)});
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
        const matched=matchMessage({address,raw,message,events:logs.get(index) ?? [],code:receipt.code,messagesInTx:messages.length});
        if (!matched) continue;
        const key={height,txHash:hash,messageIndex:index,messageType:raw.type};
        activities.push({...key,...matched.row});
        matchedEvidence.push({...key,payloadSha256:sha(raw.bytes),code:receipt.code,...matched.evidence});
      }
    }
  }
  const manifest = transactions.map(tx => ({hash:tx.hash, messageTypes:tx.messages.map(message => message.type)}));
  return {network:header.chain_id, height, time:header.time, blockHash, parentHash, source, pages, manifest, activities,matchedEvidence};
}

export async function collectActivity({node,address,fromHeight,throughHeight,request=fetch}) {
  validateAddress(address);
  if (!Number.isSafeInteger(fromHeight) || !Number.isSafeInteger(throughHeight) || fromHeight < 1 ||
    throughHeight < fromHeight || throughHeight - fromHeight >= MAX_BLOCKS) throw Error('Invalid activity range');
  const base=parseBase(node), read=reader(base,request);
  const blocks=[], hashes=new Set(), activities=[], matches=[];
  let messagesRead=0;
  for (let height=fromHeight; height<=throughHeight; height++) {
    const { activities:rows, matchedEvidence, ...block }=await scanBlock(read,address,height);
    const previous=blocks.at(-1);
    assert(!previous || (block.network === previous.network && block.parentHash === previous.blockHash), 'Block parent hash mismatch');
    for (const tx of block.manifest) {
      assert(!hashes.has(tx.hash), 'Repeated transaction across blocks');
      hashes.add(tx.hash);
      messagesRead += tx.messageTypes.length;
    }
    blocks.push(block);
    activities.push(...rows);
    matches.push(...matchedEvidence);
  }
  const network=blocks[0].network;
  const coverage={fromHeight,throughHeight,blocksRead:blocks.length,transactionsRead:hashes.size,messagesRead,
    matchedTransactions:new Set(activities.map(row=>row.txHash)).size,matchedMessages:activities.length};
  const evidence=bytesOf({network,address,sourceOrigin:new URL(base).origin,blocks,matches});
  const summary='逐块核对 ' + blocks.length + ' 个区块，在已读顶层消息中匹配到 ' + activities.length + ' 条地址记录。';
  return {evidence,report:{schemaVersion:1,id:'activity-' + sha(network + '/' + address + '/' + fromHeight).slice(0,24),
    kind:network === 'me-chain' ? 'mainnet':'testnet',title:'地址区间行为核验',subject:{kind:'address',value:address},identifiers:[address],
    network,chainId:network,throughHeight,cutoffTime:blocks.at(-1).time,ruleVersion:'me-hub-window/1.0',
    scope:'连续区块内的 Cosmos 顶层消息与逐消息回执。',summary,coverage,activities,
    claims:[{label:'区间读取',outcome:blocks.length + ' 个区块',status:'verified',category:'scope',detail:summary,evidence:['activity']},
      {label:'委托履约与授权',outcome:'暂不评级',status:'missing',category:'scope',detail:'未提供客户指令、授权与验收依据。',evidence:['activity']}],
    sources:[{id:'activity',label:'区块清单、交易摘要及逐消息回执字段',url:'evidence/activity.json',sha256:sha(evidence)}],
    limitations:['单节点观测，独立共识证明待核。','仅匹配顶层地址字段。嵌套调用、仅在内部事件出现的收款人和区间外行为均未覆盖。',
      '已确认仅指该链上动作。客户身份、任务履约、借贷偿付能力和安全等级均待补证。']}};
}

async function main() {
  const {values} = parseArgs({options:{node:{type:'string'},address:{type:'string'},from:{type:'string'},through:{type:'string'},
    out:{type:'string'},help:{type:'boolean'}}});
  const usage='node scripts/collect-activity.mjs --node <Cosmos REST> --address <me1…> --from <height> --through <height> --out <new directory> (1–30 blocks)';
  if (values.help) return console.log(usage);
  if (!values.node || !values.address || !values.out) throw Error(usage);
  const result=await collectActivity({node:values.node,address:values.address,fromHeight:Number(values.from),throughHeight:Number(values.through)});
  await publishDirectory(values.out,result,'activity.json');
  console.log(JSON.stringify({out:resolve(values.out),...result.report.coverage}));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{console.error(error.message);process.exitCode=1});
}
