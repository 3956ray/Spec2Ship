import {audit,one} from './db.mjs'
import {ensure,uuid} from './proof.mjs'
import {checkedChange} from './versions.mjs'

// An event exists exactly once per series. Resolve viewers from paid orders at read
// time so an in-flight payment can complete after publication without missing it.
const eligible=`FROM report_events e
  JOIN LATERAL (
    SELECT o.id AS "orderId",o.case_id AS "caseId",o.quote->'value'->>'title' AS title
    FROM orders o JOIN report_versions v ON o.digest=v.digest
    WHERE o.org=$1 AND o.payment IN ('paid','due') AND v.root=e.root AND v.edition<e.seq
    ORDER BY v.edition DESC,o.created,o.id LIMIT 1
  ) purchase ON true`
export async function alerts(db,g,merchant){
  ensure(['buyer','reader'].includes(g.role),'该角色无此权限',403)
  const rows=(await db.query(`SELECT e.*,purchase.* ${eligible}
    WHERE NOT EXISTS(SELECT 1 FROM alert_reads a WHERE a.grant_id=$2 AND a.event_id=e.id)
    ORDER BY e.created,e.seq,e.id LIMIT 51`,[g.org,g.id])).rows
  const items=rows.slice(0,50).map(row=>{
    const {id,kind,edition,scoreChanged,previousScore,score,reason,createdAt,observation}=checkedChange(row,merchant.signer.address)
    return {id,kind,edition,scoreChanged,previousScore,score,reason,createdAt,
      ...(observation?{observation}:{}),orderId:row.orderId,caseId:row.caseId,title:row.title,proof:row.proof}
  })
  return {items,more:rows.length>50}
}
export async function markRead(db,g,id){
  ensure(uuid(id)&&['buyer','reader'].includes(g.role))
  const row=await one(db,`SELECT purchase.* ${eligible} WHERE e.id=$2`,[g.org,id])
  ensure(row,'没有这条通知',404)
  const result=await db.query('INSERT INTO alert_reads(grant_id,event_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[g.id,id])
  if(result.rowCount)await audit(db,row.orderId,g.id,'report-alert-read',{id})
  return {read:true}
}
