import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {current} from '../scripts/registry/read.mjs'

const pins=JSON.parse(readFileSync(new URL('./registry-evidence.json',import.meta.url),'utf8'))
const last=pins.steps.at(-1)

// This endpoint only tracks the demonstration subject, which revoked permanently.
// An unavailable or inconsistent RPC read must never become a cached active score.
export function makeRegistryRoute(read=current, timeout=12500, cooldown=3000) {
  let pending, next=0
  async function query(signal) {
    const state=await read(pins,signal)
    assert.equal(state.status,'Revoked')
    assert.equal(state.version,last.version)
    assert.equal(state.digest,last.digest)
    assert.equal(state.score,null)
    assert.equal(state.verified,false)
    assert.equal(state.decision,'Unavailable')
    return state
  }
  return async function registryRoute(req,res) {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(req.method!=='GET'){
      res.writeHead(405,{Allow:'GET'})
      return res.end('{}')
    }
    if(!pending||Date.now()>=next){
      next=Infinity
      const controller=new AbortController()
      let timer
      const expired=new Promise(done=>{
        timer=setTimeout(()=>{done(null);controller.abort()},timeout)
      })
      // Bound the shared request itself. A late completion cannot replace a newer read.
      pending=Promise.race([query(controller.signal),expired]).catch(()=>null).finally(()=>{
        clearTimeout(timer)
        next=Date.now()+cooldown
      })
    }
    const value=await pending
    if(!value)res.writeHead(503,{'Retry-After':'5'})
    res.end(JSON.stringify(value??{error:'Live verification unavailable.'}))
  }
}
export const registryRoute=makeRegistryRoute()
