import {randomBytes,randomUUID} from 'node:crypto'
import {one} from './db.mjs'
import {ensure,label,money,sha} from './proof.mjs'
import {hostedME} from './settlement.mjs'
import {meTestnet} from './me-testnet.mjs'
import {getAddress} from 'ethers'

const key=()=>randomBytes(32).toString('hex')
export async function allow(db,org,role,payer,{ceiling='10000',daily='200000',credit='100000',days=7}={}){
  ensure(label(org)&&['buyer','finance','reader'].includes(role)&&Number.isInteger(days)&&days>0)
  const id=randomUUID(),token=key()
  await db.query('INSERT INTO tenants VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
    [org,getAddress(payer),money(daily),money(credit)])
  const t=await one(db,'SELECT * FROM tenants WHERE org=$1',[org])
  ensure(t.payer===getAddress(payer),'机构付款人已绑定',409)
  await db.query(`INSERT INTO grants(id,org,role,ceiling,expires)
    VALUES($1,$2,$3,$4,now()+$5*interval '1 day')`,[id,org,role,money(ceiling),days])
  await db.query("INSERT INTO sessions SELECT $1,id,'api',expires FROM grants WHERE id=$2",[sha(token),id])
  return {id,org,role,token}
}
export async function principal(db,token,roles=['buyer','reader','finance']){
  ensure(typeof token==='string' && /^[a-f0-9]{64}$/.test(token),'请通过机构入口登录',401)
  const g=await one(db,`SELECT g.*,t.payer,t.daily_limit,t.invoice_limit FROM sessions s
    JOIN grants g ON g.id=s.grant_id JOIN tenants t ON g.org=t.org
    WHERE s.digest=$1 AND s.kind IN ('api','browser') AND s.expires>now()
      AND g.expires>now() AND NOT g.revoked FOR SHARE OF g`,[sha(token)])
  ensure(g,'本次授权已失效',401)
  ensure(roles.includes(g.role),'该角色无此权限',403)
  if(hostedME){
    ensure(g.org==='Harbor-Lab','No ME testnet mandate for this organization',403)
    g.payer=meTestnet.payer
  }
  return g
}
export async function ticket(db,token){
  const g=await principal(db,token)
  const code=key()
  await db.query("INSERT INTO sessions VALUES ($1,$2,'ticket',now()+interval '90 seconds')",[sha(code),g.id])
  return code
}
export async function redeem(db,code){
  ensure(typeof code==='string'&&code.length===64)
  const t=await one(db,"DELETE FROM sessions WHERE digest=$1 AND kind='ticket' AND expires>now() RETURNING grant_id",[sha(code)])
  ensure(t,'登录链接已使用或过期',401)
  const token=key()
  await db.query("INSERT INTO sessions VALUES($1,$2,'browser',now()+interval '30 minutes')",[sha(token),t.grant_id])
  await principal(db,token)
  return token
}
