import {randomBytes} from 'node:crypto'
import {verifyMessage} from 'ethers'
import {one} from '../../src/commerce/db.mjs'
import {sha,ensure} from '../../src/commerce/proof.mjs'

export const requestText=(origin,time,nonce)=>['Spec2Ship HARBOR buyer login v1',origin,time,nonce].join('\n')
export async function startSession(db,origin,operator,header){
  const parts=/^Harbor (\d{13})\.([0-9a-f]{64})\.(0x[a-f0-9]{130})$/.exec(header||'')
  ensure(parts&&Math.abs(Date.now()-Number(parts[1]))<60000,'Expired login',401)
  const message=requestText(origin,parts[1],parts[2])
  let address
  try{address=verifyMessage(message,parts[3])}catch{}
  ensure(address===operator,'Institution required',401)
  const g=await one(db,`SELECT grant_id FROM sessions s JOIN grants g ON s.grant_id=g.id
    WHERE digest=$1 AND kind='operator' AND NOT revoked AND g.expires>now() AND s.expires>now()`,[sha(operator)])
  ensure(g,'Institution unavailable',401)
  await db.query("DELETE FROM sessions WHERE kind='used' AND expires<now()")
  ensure(await one(db,`INSERT INTO sessions VALUES ($1,$2,'used',now()+interval '3 minutes')
    ON CONFLICT DO NOTHING RETURNING digest`,[sha(message),g.grant_id]),'Login already used',401)
  const token=randomBytes(32).toString('hex')
  await db.query("INSERT INTO sessions VALUES ($1,$2,'api',now()+interval '8 hours')",[sha(token),g.grant_id])
  return token
}
