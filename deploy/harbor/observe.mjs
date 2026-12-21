import {initFeed} from '../../src/feed/store.mjs'
import {hostedTick} from '../../src/feed/publish.mjs'
import pins from '../../src/feed/deployment.json' with {type:'json'}
import {testnetRpc} from '../../scripts/me-payment/rpc.mjs'
import {hostedME} from '../../src/commerce/settlement.mjs'
import {createPublicKey,verify} from 'node:crypto'
import {one} from '../../src/commerce/db.mjs'
import {configure,tick,evaluateScan} from '../../src/commerce/monitoring.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {snapshot} from '../../scripts/protocol/samples.mjs'
import {resilientFollow} from '../../scripts/protocol/failover.mjs'

// Public verification material only. Cloudflare holds the scheduled worker's
// dedicated signer. It cannot sign reports, pay or select an account to observe.
const verifier=createPublicKey({format:'jwk',key:{"kty":"EC","key_ops":["verify"],"ext":true,"crv":"P-256","x":"pnLu6Vg-92p2OLio2cHS2bsR6PRtkOGhcN2csOZyHRU","y":"Nqi60hKFI7z05-s-DoSG2YYDW-7dIyxZI04Z06JxVOg"}})
export const path='/internal/harbor/observe'
export function validDispatch(origin,slot,signature,key=verifier,now=Date.now()){
  if(!/^\d{8}$/.test(slot)||!/^[-A-Za-z0-9+/]{86}==$/.test(signature))return false
  const age=now-Number(slot)*60000
  if(age< -15000||age>180000)return false
  const message=['harbor-observe-v1',origin,path,slot].join('\n')
  return verify('sha256',Buffer.from(message),{key,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64'))
}

export async function initObserver(store){
  await store.transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtext('harbor-observe-setup'))")
    await initFeed(db)
    await db.query(`CREATE TABLE IF NOT EXISTS harbor_scheduler (
      singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),slot integer NOT NULL,
      started timestamptz NOT NULL DEFAULT clock_timestamp(),finished timestamptz,failures integer NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS harbor_probes (
        sample text PRIMARY KEY CHECK(sample IN ('guardian','agent')),
        height integer NOT NULL,hash text,first_height integer NOT NULL,audit_from integer,input jsonb,
        checked timestamptz,changed timestamptz,behind boolean NOT NULL DEFAULT true,
        scans integer NOT NULL DEFAULT 0,errors integer NOT NULL DEFAULT 0,
        due timestamptz NOT NULL DEFAULT now(),lease_until timestamptz,slot integer
      )`)
    for(const sample of ['guardian','agent']){
      const {protocol:p}=collection(await snapshot(sample))
      await db.query(`INSERT INTO harbor_probes(sample,height,first_height) VALUES($1,$2,$2+1)
        ON CONFLICT DO NOTHING`,[sample,p.throughHeight])
    }
  })
}

// Follow the two publicly documented examples independently from buyers.
// These cursors never create a purchase, an entitlement or an alert.
async function probe(store,slot,sample,scan){
  const db=store.pool
  const job=await one(db,`UPDATE harbor_probes SET slot=$2,lease_until=now()+interval '4 minutes'
    WHERE sample=$1 AND due<=now() AND (lease_until IS NULL OR lease_until<now())
    RETURNING *`,[sample,slot])
  if(!job)return
  try{
    const data=collection(job.input??await snapshot(sample))
    const cursor=job.hash?{height:job.height,hash:job.hash,first:job.first_height,auditFrom:job.audit_from}:null
    const signal=AbortSignal.timeout(170000)
    const batch=await scan(data,cursor,{signal})
    signal.throwIfAborted()
    const r=evaluateScan(data,{...job,protocol:data.protocol.name},batch)
    const committed=await db.query(`UPDATE harbor_probes SET height=$3,hash=$4,audit_from=$5,behind=$6,errors=0,
      checked=clock_timestamp(),scans=scans+1,lease_until=NULL,due=now()+CASE WHEN $6 THEN interval '0 seconds' ELSE interval '35 seconds' END,
      input=coalesce($7::jsonb,input),changed=CASE WHEN $7::jsonb IS NULL THEN changed ELSE now() END
      WHERE sample=$1 AND slot=$2 AND lease_until>now()`,
      [sample,slot,r.height,r.hash,r.auditFrom??null,r.behind,r.observation?batch.input:null])
    return committed.rowCount===1&&r.behind
  }catch(e){
    await db.query(`UPDATE harbor_probes SET errors=errors+1,lease_until=NULL,
      due=now()+least(240,10*power(2,least(5,errors)))*interval '1 second'
      WHERE sample=$1 AND slot=$2`,[sample,slot])
    throw e
  }
}

// Reacquire a lease and commit each 5k-block window. A partial catch-up
// survives eviction. Return to one window per scheduled check at the tip.
async function followGuardian(store,slot,scan){
  const end=Date.now()+35000
  for(let i=0;i<8&&Date.now()<end;i++){
    if(!await probe(store,slot,'guardian',scan))break
  }
}

export async function enroll(store){
  const {rows}=await store.pool.query(`SELECT DISTINCT ON(v.root) o.id,v.root FROM orders o
    JOIN grants g ON g.id=o.grant_id JOIN report_versions v USING(digest)
    JOIN report_series s ON v.root=s.root LEFT JOIN report_monitors m ON m.root=v.root
    WHERE o.org='Harbor-Lab' AND o.payment IN ('paid','due') AND o.state='accepted'
      AND o.quote->'value'->'search'->>'source'='live' AND NOT s.revoked AND s.edition=1
      AND NOT g.revoked AND g.expires>now() AND m.root IS NULL ORDER BY v.root,o.created LIMIT 8`)
  for(const row of rows)await store.transaction(async db=>{
    if(!await one(db,'SELECT 1 FROM report_monitors WHERE root=$1',[row.root]))await configure(db,row.id,true)
  })
}

async function feed(store,merchant){
  if(!hostedME)return
  const rpc=testnetRpc()
  try{await hostedTick(store,rpc,pins,merchant)}
  finally{rpc.destroy()}
}

export async function dispatch(store,merchant,slot,scan=resilientFollow){
  const {pool}=store
  const accepted=await one(pool,`INSERT INTO harbor_scheduler(slot) VALUES($1)
    ON CONFLICT(singleton) DO UPDATE SET slot=$1,started=now()
    WHERE harbor_scheduler.slot<$1 RETURNING slot`,[slot])
  if(!accepted)return false
  const enrolled=await Promise.allSettled([enroll(store)])
  const results=await Promise.allSettled([
    probe(store,slot,'agent',scan),followGuardian(store,slot,scan),
    tick(store,merchant,scan,{lang:'en'}),feed(store,merchant)
  ])
  results.splice(2,0,...enrolled)
  const errors=results.flatMap((r,i)=>r.status==='rejected'?[['hub','evm','enroll','order','registry'][i]]:[])
  await pool.query(`UPDATE harbor_scheduler SET finished=now(),failures=$2 WHERE slot=$1`,[slot,errors.length])
  console.log(JSON.stringify({event:'scheduled-observation',slot,errors}))
  if(errors.length)throw Error('Observation incomplete')
  return true
}

export async function publicHealth(pool){
  const {rows}=await pool.query(`SELECT CASE sample WHEN 'agent' THEN 'Rillo' ELSE 'ME Guardian' END AS protocol,
    height,checked AS "checkedAt",changed AS "lastChangeAt",scans,
    CASE WHEN errors>0 THEN 'retrying' WHEN checked IS NULL THEN 'starting'
      WHEN checked<now()-interval '5 minutes' THEN 'stale' WHEN behind THEN 'catching-up'
      ELSE 'watching' END AS state FROM harbor_probes ORDER BY sample`)
  return {scope:'public-testnet-examples',protocols:rows}
}
