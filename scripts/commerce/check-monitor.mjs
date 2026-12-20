// Offline acceptance of test artifacts. The merchant pin must be supplied by
// the reviewer independently of the JSON file.
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {authenticateEnvelope,checkPair} from '../../src/commerce/proof.mjs'

const [dir,name,pin]=process.argv.slice(2)
assert.ok(dir&&['rillo','guardian'].includes(name)&&/^0x[\da-f]{40}$/i.test(pin))
const read=ext=>readFile(join(dir,name+'.'+ext))
const record=JSON.parse(await read('json'))
const event=authenticateEnvelope('report change',record.notification,pin)
assert.equal(event.kind,'refresh')
assert.equal(event.previous.subject,event.latest.subject)
assert.equal(event.previous.network,event.latest.network)
assert.deepEqual(event.previousScore,record.before)
assert.deepEqual(event.score,record.after)
const verified=await checkPair(await read('html'),await read('pdf'),event.latest)
assert.equal(verified.htmlSha256,event.latest.htmlSha256)
const p=verified.data.protocol
assert.equal(event.observation.protocol,p.name)
assert.equal(p.throughHeight,record.cutoff)
assert.ok(event.observation.throughHeight>=p.throughHeight)
assert.equal(p.score.points,event.score.points)
assert.equal(p.score.grade,event.score.grade)
console.log(JSON.stringify({event:event.id,protocol:p.name,verified:true,score:event.score,
  matched:p.control.matched,checkedThrough:event.observation.throughHeight}))
