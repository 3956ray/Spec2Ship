import {demoPair} from '../scripts/delivery/pair.mjs'
import {snapshot} from '../scripts/protocol/samples.mjs'
import {collection} from '../src/passport/protocol/index.mjs'

// Two public, archived examples only. Never serve a private order via this route.
export function examples(){
  const cache=new Map()
  return async (req,res,path)=>{
    const match=/^\/examples\/(rillo|guardian)\.(html|pdf)$/.exec(path)
    if(!match||!['HEAD','GET'].includes(req.method))return false
    const [,sku,ext]=match
    if(!cache.has(sku)||cache.get(sku).until<Date.now()){
      const build=snapshot(sku==='rillo'?'agent':'guardian').then(input=>
        demoPair(collection(input),{view:{lang:'en',pdfFile:sku+'.pdf'}}))
      cache.set(sku,{build,until:Date.now()+86400000})
    }
    try{
      const bytes=(await cache.get(sku).build)[ext]
      res.writeHead(200,{'Content-Type':ext==='html'?'text/html; charset=utf-8':'application/pdf',
        'Content-Length':bytes.length,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'})
      res.end(req.method==='HEAD'?undefined:bytes)
    }catch{
      cache.delete(sku)
      res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Retry-After':'5'})
      res.end('Could not prepare the sample. Check the local Chrome installation and try again.')
    }
    return true
  }
}
