// No signing, checkpoint writes or production routing. Only public testnet reads.
import {createServer} from 'node:http'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {evm,network} from '../../src/passport/protocol/config.mjs'
import {snapshot} from '../protocol/samples.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {follow,hubBlock,paymentWindow,checkReceipts} from '../protocol/follow.mjs'
import {provider,readPublic} from '../protocol/rpc.mjs'
import {withStandby} from '../protocol/failover.mjs'
import {readRillo} from '../protocol/hub.mjs'
import {accounts} from '../../src/passport/protocol/config.mjs'
import {createHash} from 'node:crypto'

const input=await snapshot('guardian')
const data=collection(input)
const {height}=await hubBlock('latest')
const start=height-30
const anchor=await hubBlock(start)
const cursor={height:start,hash:'0x'+anchor.hash,first:start+1}
const main=provider(evm)
async function publicSdk(url,options){
  assert.equal(url,evm)
  const {method}=JSON.parse(options.body)
  assert.ok(['eth_chainId','eth_getBlockByNumber','eth_getLogs','eth_getTransactionByHash'].includes(method))
  return readPublic('http://118.175.0.249:8545',options)
}
const sdk=provider(evm,publicSdk)
const hex=n=>'0x'+n.toString(16)
const block=(rpc,n)=>rpc('eth_getBlockByNumber',[hex(n),false])
for(const rpc of [main,sdk]){
  assert.equal(+await rpc('eth_chainId'),400)
  assert.equal((await block(rpc,start)).hash,cursor.hash)
}
async function consensus(n){
  const r=await readPublic('https://beta-hub-26657.explorer-testnet.me/block?height='+n)
  assert.ok(r.ok)
  const {result}=await r.json()
  assert.equal(result.block.header.chain_id,network)
  assert.equal(+result.block.header.height,n)
  const hash=result.block_id.hash.toLowerCase()
  assert.match(hash,/^[0-9a-f]{64}$/)
  return hash
}
assert.equal(await consensus(start),anchor.hash)
// Break only the drill client's route. Public endpoints and the live watcher remain untouched.
const gate=createServer((req,res)=>res.end('ready'))
await once(gate.listen(0,'127.0.0.1'),'listening')
const route='http://127.0.0.1:'+gate.address().port
assert.equal(await (await fetch(route)).text(),'ready')
await new Promise(resolve=>gate.close(resolve))
const lost=()=>fetch(route,{redirect:'error',signal:AbortSignal.timeout(2000)})
const at=new Date().toISOString()
const t=performance.now()
const batch=await withStandby(()=>follow(data,cursor,{request:lost}),()=>follow(data,cursor,{request:publicSdk}))
const seconds=Math.ceil(performance.now()-t)/1000
assert.ok(batch.height>start&&!batch.behind)
const receipts=new Map()
const p=data.protocol
assert.deepEqual(await paymentWindow(p,Math.min(...p.rows.map(r=>r.height)),p.throughHeight,sdk,receipts),[])
assert.equal(receipts.size,p.rows.length)
checkReceipts(input,receipts)
const readIndex=async(key,n)=>{
  const query=JSON.stringify(key+"='"+accounts.agent+"' AND tx.height<="+n)
  const params=new URLSearchParams({query,per_page:'100',page:'1'})
  const response=await readPublic('https://beta-hub-26657.explorer-testnet.me/tx_search?'+params)
  assert.ok(response.ok)
  const {result}=await response.json()
  const rows=result.txs??[]
  assert.equal(String(rows.length),result.total_count)
  assert.ok(rows.length<100)
  return rows.map(r=>{
    assert.ok(+r.height<=n&&+r.height>0)
    assert.equal(createHash('sha256').update(Buffer.from(r.tx,'base64')).digest('hex').toUpperCase(),r.hash)
    return r.height+':'+r.hash
  })
}
const rillo=await snapshot('agent')
const selectors=JSON.parse(Buffer.from(rillo.evidence,'base64')).discovery.indexes.map(x=>x.key)
const h=performance.now()
const {hash,index}=await withStandby(()=>hubBlock(batch.height,lost),async()=>{
  const hash=await consensus(batch.height)
  const index=[]
  for(const key of [...selectors,'wasm.agent'])index.push(await readIndex(key,batch.height))
  assert.equal(await consensus(batch.height),hash)
  return {hash,index}
})
const headerSeconds=Math.ceil(performance.now()-h)/1000
assert.equal('0x'+hash,batch.hash)
assert.equal((await block(main,batch.height)).hash,batch.hash)
assert.equal((await hubBlock(batch.height)).hash,hash)
const primary=await readRillo(accounts.agent,readPublic,await hubBlock(batch.height))
const discovery=JSON.parse(Buffer.from(primary.evidence,'base64')).discovery
const keys=items=>items.flatMap(([height,hashes])=>hashes.map(hash=>height+':'+hash)).sort()
assert.ok(primary.context.index.complete&&discovery.indexes.every(x=>x.complete))
assert.deepEqual([...new Set(index.slice(0,-1).flat())].sort(),keys(discovery.candidates))
assert.deepEqual(index.at(-1).sort(),keys(primary.context.candidates))
assert.deepEqual(index.map(x=>x.length),[...discovery.indexes,primary.context.index].map(x=>x.total))
console.log(JSON.stringify({at,start,startHash:anchor.hash,height:batch.height,hash,receipts:receipts.size,
  indexTotals:index.map(x=>x.length),
  drills:[{name:'ME Guardian 节点切换',scope:'本地断开首选路径，公开测试网备用接口重扫，主路径恢复后复核。物理独立性未知',seconds,result:'通过'},
    {name:'Rillo 索引切换',scope:'区块头与八类交易索引切换，回执解析仍依赖原接口',seconds:headerSeconds,result:'通过'}]}))
