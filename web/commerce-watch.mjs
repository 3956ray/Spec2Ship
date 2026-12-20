import {ensure,sha} from '../src/commerce/proof.mjs'

// One bounded query per instance per tick. No database connection per viewer.
// Only send invalidations; an authenticated re-read supplies the durable events.
export function watchers(store,interval=2000){
  const peers=new Set()
  let timer,busy=false
  async function tick(){
    if(busy||!peers.size)return
    busy=true
    const watching=[...peers]
    try{
      const {rows}=await store.pool.query(`WITH viewers AS (
          SELECT s.digest,g.org,g.id FROM sessions s JOIN grants g ON s.grant_id=g.id
          WHERE s.digest=ANY($1) AND s.expires>now() AND g.expires>now() AND NOT g.revoked
          AND g.role IN ('reader','buyer') AND s.kind IN ('browser','api')
        ), versions AS (
          SELECT o.org,count(*) AS n,coalesce(sum(r.edition),0) AS seq,count(*) FILTER(WHERE r.revoked) AS revoked
          FROM orders o JOIN report_versions v ON o.digest=v.digest JOIN report_series r USING(root)
          WHERE o.org IN (SELECT org FROM viewers) AND o.payment IN ('due','paid') GROUP BY o.org
        ) SELECT w.digest,v.n,v.seq,v.revoked,
          (SELECT count(*) FROM alert_reads WHERE grant_id=w.id) AS seen
          FROM viewers w LEFT JOIN versions v USING(org)`,[[...new Set(watching.map(p=>p.digest))]])
      const updates=new Map(rows.map(r=>[r.digest,JSON.stringify(r)]))
      for(const p of watching){
        if(!peers.has(p))continue
        const state=updates.get(p.digest)
        if(!state){p.res.end();continue}
        if(state!==p.state||Date.now()-p.last>=15000){
          const message=state!==p.state?'event: change\ndata: {"refresh":true}\n\n':': ping\n\n'
          if(!p.res.write(message))p.res.end()
          p.last=Date.now()
          p.state=state
        }
      }
    }catch{
      for(const p of watching)p.res.end()
    }finally{busy=false}
  }
  return (res,token)=>{
    ensure(peers.size<256,'实时连接已满，请轮询报告动态',429)
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no'})
    res.write('retry: 3000\n\n')
    const p={res,digest:sha(token)}
    peers.add(p)
    res.once('close',()=>{
      peers.delete(p)
      if(!peers.size){clearInterval(timer);timer=null}
    })
    timer??=setInterval(tick,interval).unref()
    void tick()
  }
}
