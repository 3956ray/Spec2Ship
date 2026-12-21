import {initAssessments} from "../assessment/store.mjs"
import {one} from '../commerce/db.mjs'
import {ensure,signEnvelope,authenticateEnvelope} from '../commerce/proof.mjs'
import {series,walletKey} from './model.mjs'

export async function initFeed(db){
  await initAssessments(db)
  await db.query(`CREATE TABLE IF NOT EXISTS rp_stream (
    key text PRIMARY KEY, subject text NOT NULL, checked timestamptz,
    input json, version integer NOT NULL DEFAULT 0, digest text, due timestamptz DEFAULT now(),
    pending json, failures integer NOT NULL DEFAULT 0, last_error text);
    CREATE UNIQUE INDEX IF NOT EXISTS rp_feed_sender ON rp_stream ((true)) WHERE pending IS NOT NULL;
    CREATE TABLE IF NOT EXISTS rp_feed_events (
      seq bigserial PRIMARY KEY, key text NOT NULL REFERENCES rp_stream, version integer NOT NULL,
      proof jsonb NOT NULL, tx text UNIQUE NOT NULL, UNIQUE(key,version));
    CREATE TABLE IF NOT EXISTS rp_feed_ack (
      org text NOT NULL, seq bigint NOT NULL REFERENCES rp_feed_events, proof jsonb NOT NULL,
      PRIMARY KEY(org,seq))`)
}

// Only authenticated Harbor-Lab readers of live monitored Rillo orders receive
// wallet alerts. The isolated public report is available to the demo tenant.
const monitored=`SELECT DISTINCT v.facts->'scope'->>2 AS subject FROM report_monitors m
  JOIN report_series s USING(root) JOIN report_versions v ON m.root=v.root
  JOIN orders o ON v.digest=o.digest JOIN grants g ON o.grant_id=g.id
  WHERE m.enabled AND m.protocol='Rillo' AND NOT s.revoked AND NOT g.revoked AND g.expires>now()
    AND o.org=$1 AND o.state='accepted' AND o.payment IN ('paid','due')
    AND o.quote->'value'->'search'->>'source'='live'`
export async function candidates(db,org='Harbor-Lab'){
  const {rows}=await db.query(monitored,[org])
  return rows.filter(r=>r.subject?.length===41).map(r=>({subject:r.subject,key:walletKey(r.subject)}))
}
export async function record(db,merchant,stream,event){
  const {key,version,pending:job}=stream
  const value={chainId:400,registry:job.registry,lender:job.lender,series:key,previous:job.previous,
    change:event.status==='Revoked'?{scoreChanged:false,from:null,to:null,added:0}:job.change,...event,confirmedAt:new Date().toISOString()}
  const proof=await signEnvelope('registry change',value,merchant.signer)
  await db.query(`WITH advanced AS (
    UPDATE rp_stream SET version=$3,digest=$4,input=$5,pending=NULL,failures=0,last_error=NULL,
      due=now(),checked=now() WHERE key=$1 AND version=$2 AND pending->>'tx'=$6 RETURNING key)
    INSERT INTO rp_feed_events(key,version,proof,tx) SELECT key,$3::int,$7,$6 FROM advanced`,
    [key,version,event.version,event.digest,job.input,job.tx,proof])
}
export async function history(db){
  const {rows}=await db.query(`SELECT proof FROM rp_feed_events WHERE key=$1 AND
    (proof->'value'->>'mode'<>'renewal' OR version=(SELECT max(version) FROM rp_feed_events WHERE key=$1))
    ORDER BY version`,[series])
  return rows.map(({proof})=>proof.value)
}
export async function inbox(db,g,merchant,body,publicOnly=false){
  ensure(g.org==='Harbor-Lab'&&['buyer','reader'].includes(g.role),'Forbidden',403)
  const keys=publicOnly?[series]:[series,...(await candidates(db,g.org)).map(x=>x.key)]
  if(!body){
    const {rows}=await db.query(`SELECT e.seq,e.proof FROM rp_feed_events e
      LEFT JOIN rp_feed_ack a ON e.seq=a.seq AND a.org=$1
      WHERE e.key=ANY($2::text[]) AND a.seq IS NULL AND e.proof->'value'->>'mode'<>'renewal'
      ORDER BY e.seq LIMIT 50`,[g.org,keys])
    return {items:rows}
  }
  ensure(/^[1-9][0-9]{0,17}$/.test(body.seq)&&typeof body.seq==='string')
  const row=await one(db,'SELECT proof FROM rp_feed_events WHERE seq=$1 AND key=ANY($2::text[])',[body.seq,keys])
  ensure(row,'Unknown subscription',404)
  const v=authenticateEnvelope('registry change',row.proof,merchant.signer.address)
  ensure(body.digest===v.digest&&body.tx===v.tx,'Version mismatch',409)
  const proof=await signEnvelope('registry ack',{series:v.series,tx:v.tx,digest:v.digest,
    version:v.version,acknowledgedAt:new Date().toISOString()},merchant.signer)
  await db.query('INSERT INTO rp_feed_ack(org,seq,proof) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[g.org,body.seq,proof])
  return (await one(db,'SELECT proof FROM rp_feed_ack WHERE org=$1 AND seq=$2',[g.org,body.seq])).proof
}
