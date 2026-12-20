// Read-only checks on a test standby. The operator must fence the old writer separately.
import {isDeepStrictEqual} from 'node:util'
import {one} from './db.mjs'
import {authenticateEnvelope,ensure} from './proof.mjs'

export function checkReplica(row,goal){
  ensure(row?.standby===true&&row.synced===true&&row.paused===false&&
    /^[1-9]\d+$/.test(goal.cluster)&&row.cluster===goal.cluster,'备库未追平或集群不匹配',409)
  ensure(row.orderId===goal.orderId&&row.root===goal.root&&row.eventId===goal.eventId&&
    row.seq===goal.seq&&row.digest===goal.digest&&row.height===goal.height&&
    row.hash===goal.hash&&row.revoked===false&&row.enabled===true,'订单、事件或监测进度不一致',409)
}

// Only for a frozen test series with one original order and a single outstanding refresh.
export async function verifyReplica(db,goal){
  const row=await one(db,`SELECT pg_is_in_recovery() AS standby,
      (SELECT system_identifier::text FROM pg_control_system()) AS cluster,
      pg_last_wal_replay_lsn()>=$1::pg_lsn AS synced,pg_is_wal_replay_paused() AS paused,
      o.id AS "orderId",m.root,e.id AS "eventId",e.seq,v.digest,m.height,m.block_hash AS hash,s.revoked,m.enabled
    FROM orders o JOIN report_series s ON s.root=o.digest
    JOIN report_versions v ON v.root=s.root AND v.edition=s.edition
    JOIN report_events e ON e.root=s.root AND e.seq=s.edition
    JOIN report_monitors m ON m.root=s.root
    WHERE o.id=$2 AND o.payment IN ('paid','due') AND m.head=v.digest`,[goal.lsn,goal.orderId])
  checkReplica(row,goal)
}

export function verifyRecovery({pin,offer,prior,restored,notification,goal}){
  const q=authenticateEnvelope('quote',offer,pin)
  const event=authenticateEnvelope('report change',notification,pin)
  ensure(q.id===goal.orderId&&q.trust.htmlSha256===goal.root&&event.id===goal.eventId&&
    event.kind==='refresh'&&event.seq===goal.seq&&event.root===goal.root&&
    event.latest.htmlSha256===goal.digest&&event.observation.throughHeight===goal.height&&
    event.scoreChanged===!isDeepStrictEqual(event.score,event.previousScore)&&
    isDeepStrictEqual(event.previous,q.trust),'原单与恢复事件不一致',409)
  for(const status of [prior,restored]){
    const v=authenticateEnvelope('report status',status,pin)
    ensure(v.authority===pin&&v.orderId===q.id&&v.quoteSignature===offer.signature&&v.org===q.org&&
      v.seq===event.seq&&v.state==='superseded'&&v.root===event.root&&v.monitor.height===goal.height&&
      isDeepStrictEqual(v.latestTrust,event.latest)&&isDeepStrictEqual(v.latestScore,event.score)&&
      isDeepStrictEqual(v.score,event.previousScore),'恢复后版本或评分不一致',409)
  }
  ensure(prior.value.nonce!==restored.value.nonce&&Date.parse(prior.value.asOf)<=Date.parse(restored.value.asOf),
    '恢复后必须重新查询原单',409)
  return event
}
