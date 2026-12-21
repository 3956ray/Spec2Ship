// One signed request per UTC minute. This worker has no fetch handler, RPC,
// payment credential or database access. No order identifier leaves Render.
const origin = 'https://spec2ship-passport-m85o.onrender.com'
const path = '/internal/harbor/observe'
const until = Date.parse('2027-01-17T09:45:00Z')

export default {
  async scheduled(event, env) {
    const slot = Math.floor(event.scheduledTime / 60000)
    if (Date.now() >= until || Math.abs(Date.now() - event.scheduledTime) > 120000) return
    const key = await crypto.subtle.importKey('jwk', JSON.parse(env.CRON_SIGNER),
      {name:'ECDSA', namedCurve:'P-256'}, false, ['sign'])
    const text = ['harbor-observe-v1',origin,path,slot].join('\n')
    const sig = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(text))
    const signature = btoa(String.fromCharCode(...new Uint8Array(sig)))
    const response = await fetch(origin + path, {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(220000),
      headers:{'X-Observation-Slot':String(slot),'X-Observation-Signature':signature}
    })
    if (response.status !== 204) throw Error('Monitor dispatch failed with HTTP ' + response.status)
  }
}
