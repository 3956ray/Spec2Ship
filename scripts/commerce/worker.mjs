import {setTimeout as sleep} from 'node:timers/promises'
import {connect} from '../../src/commerce/db.mjs'
import {configure,tick} from '../../src/commerce/monitoring.mjs'
import {merchant} from './local.mjs'
import {resilientFollow as follow} from '../protocol/failover.mjs'

const [cmd,id]=process.argv.slice(2)
const store=connect()
let stopping=false
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{stopping=true})
try{
  if(['enable','pause'].includes(cmd)){
    console.log(await store.transaction(db=>configure(db,id,cmd==='enable')))
  }else if(cmd==='health'){
    const {rows}=await store.pool.query(`SELECT count(*)::int AS enabled,
      count(*) FILTER(WHERE failures>0)::int AS retrying,
      count(*) FILTER(WHERE behind)::int AS catching_up,
      count(*) FILTER(WHERE coalesce(checked,due)<now()-interval '5 minutes')::int AS stale,
      count(*) FILTER(WHERE deadline<now())::int AS abandoned
      FROM report_monitors WHERE enabled`)
    console.log(JSON.stringify(rows[0]))
    if(rows[0].stale||rows[0].abandoned||rows[0].retrying)process.exitCode=1
  }else if(cmd==='run'||cmd==='once'){
    const signer=await merchant()
    do{
      try{
        const r=await tick(store,signer,follow)
        if(r||cmd==='once')console.log(JSON.stringify(r))
        if(!r&&cmd==='run'&&!stopping)await sleep(2000)
      }catch(e){
        console.error(JSON.stringify({at:new Date(),error:'monitor-cycle-failed',type:e.name}))
        if(cmd==='once'){process.exitCode=1;break}
        if(!stopping)await sleep(2000)
      }
    }while(!stopping&&cmd==='run')
  }else throw Error('monitor enable|pause <order UUID> / run / once / health')
}finally{await store.close()}
