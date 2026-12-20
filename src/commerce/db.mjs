import {settlement} from './settlement.mjs'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import pg from 'pg'

export function connect({url=process.env.RP_DATABASE_URL, schema=process.env.RP_SCHEMA || 'rp25', max=8}={}) {
  if(!/^rp25[a-z0-9_]{0,45}$/.test(schema)) throw Error('Invalid schema')
  if((settlement.chainId===400)!==/^rp25me_[a-f0-9]{16}$/.test(schema)||
     (settlement.chainId===400&&(schema!==process.env.RP_SCHEMA||url)))throw Error('Payment schema mismatch')
  const pool=new pg.Pool({
    ...(url?{connectionString:url}:{host:resolve('tmp/rp25'),port:55429,database:'postgres',user:'rp_demo'}),
    options:'-c search_path='+schema+',pg_catalog -c timezone=UTC -c statement_timeout=15000 -c idle_in_transaction_session_timeout=20000',
    max,connectionTimeoutMillis:10000,idleTimeoutMillis:10000,application_name:'spec2ship-commerce'
  })
  pool.on('error',e=>console.error('Commerce connection lost',e.code))
  async function transaction(run){
    const db=await pool.connect()
    try {
      await db.query('BEGIN')
      const result=await run(db)
      await db.query('COMMIT')
      return result
    } catch(e) {
      await db.query('ROLLBACK').catch(()=>{})
      throw e
    } finally {db.release()}
  }
  async function migrate(){
    const {adopt}=await import('./versions.mjs')
    const sql=await readFile(new URL('schema.sql',import.meta.url),'utf8')
    await transaction(async db=>{
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[schema])
      await db.query('CREATE SCHEMA IF NOT EXISTS '+schema)
      await db.query(sql)
      if(settlement.chainId===400){
        await db.query('CREATE TABLE IF NOT EXISTS me_currency (singleton boolean PRIMARY KEY CHECK(singleton),asset text NOT NULL)')
        await db.query('INSERT INTO me_currency VALUES(true,$1) ON CONFLICT DO NOTHING',[settlement.asset])
        if((await one(db,'SELECT asset FROM me_currency')).asset!==settlement.asset)throw Error('ME token mismatch')
      }
      await adopt(db)
    })
  }
  return {pool,transaction,migrate,close:()=>pool.end()}
}
export async function one(db,query,args=[]) {
  return (await db.query(query,args)).rows[0]
}
export async function audit(db,id,actor,event,detail={}) {
  await db.query('INSERT INTO audit(order_id,actor,event,detail) VALUES($1,$2,$3,$4)',[id,actor,event,detail])
}
