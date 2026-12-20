// Pre-render the two documented public examples once, outside the web request path.
import {mkdir,writeFile} from 'node:fs/promises'
import {snapshot} from '../../scripts/protocol/samples.mjs'
import {collection} from '../../src/passport/protocol/index.mjs'
import {demoPair} from '../../scripts/delivery/pair.mjs'

await mkdir('tmp/examples',{recursive:true})
for(const [sku,sample] of [['rillo','agent'],['guardian','guardian']]){
  const pair=await demoPair(collection(await snapshot(sample)),{view:{lang:'en',pdfFile:sku+'.pdf'}})
  for(const ext of ['html','pdf','trust']){
    await writeFile('tmp/examples/'+sku+'.'+ext,ext==='trust'?JSON.stringify(pair.trust):pair[ext])
  }
}
