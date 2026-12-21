import {hostedME,settlement} from './settlement.mjs'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import pg from 'pg'

export function connect({url=process.env.RP_DATABASE_URL, schema=process.env.RP_SCHEMA || 'rp25', max=8}={}) {
  if(!/^rp25[a-z0-9_]{0,45}$/.test(schema)) throw Error('Invalid schema')
  if(hostedME){
    if(schema!=='rp25'||!url||url!==process.env.RP_DATABASE_URL||!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(process.env.RENDER_EXTERNAL_URL))
      throw Error('Hosted checkout requires its private Render database')
  }else if((settlement.chainId===400)!==/^rp25me_[a-f0-9]{16}$/.test(schema)||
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
      if(hostedME)await migrateCheckout(db,settlement)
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

export async function migrateCheckout(db,{network,asset}){
  // Keep paid orders, their original quotes, issue records and access intact.
  // Drain in-flight writers, then fence old processes for the whole rollout.
  await db.query('LOCK TABLE orders IN SHARE ROW EXCLUSIVE MODE')
  await db.query(`CREATE OR REPLACE FUNCTION guard_checkout_currency() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (NEW.quote->'value'->>'network',NEW.quote->'value'->>'asset') IS DISTINCT FROM (TG_ARGV[0],TG_ARGV[1]) THEN
        IF TG_OP='INSERT' OR NEW.quote IS DISTINCT FROM OLD.quote OR NEW.state NOT IN ('expired','cancelled') THEN
          RAISE EXCEPTION 'Retired settlement profile';
        END IF;
      END IF;
      RETURN NEW;
    END
  $$`)
  await db.query('DROP TRIGGER IF EXISTS checkout_currency ON orders')
  const trigger=await one(db,`SELECT format('CREATE TRIGGER checkout_currency BEFORE INSERT OR UPDATE OF quote,state,payment
    ON orders FOR EACH ROW EXECUTE FUNCTION guard_checkout_currency(%L,%L)', $1::text, $2::text) AS sql`,[network,asset])
  await db.query(trigger.sql)
  const legacy="(quote->'value'->>'network',quote->'value'->>'asset') IS DISTINCT FROM ($1::text,$2::text)"
  const pins=[network,asset]
  if(await one(db,"SELECT 1 FROM orders WHERE payment IN ('pending','due') AND "+legacy+" LIMIT 1",pins))
    throw Error('Outstanding legacy settlement requires reconciliation first')
  await db.query("UPDATE orders SET state='expired' WHERE payment='unpaid' AND state IN ('accepted','quoted') AND "+legacy,pins)
}
