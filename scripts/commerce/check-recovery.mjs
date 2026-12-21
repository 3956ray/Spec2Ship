// The independent pin comes from the drill's console output. No network, no writes.
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {verifyRecovery} from '../../src/commerce/recovery.mjs'
import {checkPair} from '../../src/commerce/proof.mjs'

const [dir,pin]=process.argv.slice(2)
assert.ok(dir&&/^0x[a-fA-F0-9]{40}$/.test(pin),'Expected evidence directory and independent merchant address')
const read=file=>readFile(join(dir,file))
const proof=JSON.parse(await read('proof.json'))
const event=verifyRecovery({...proof,pin})
const result=JSON.parse(await read('result.json'))
const {data:{protocol:p}}=await checkPair(await read('report.html'),await read('report.pdf'),event.latest)
assert.equal(p.name,event.observation.protocol)
assert.equal(p.throughHeight,proof.goal.height)
assert.deepEqual({points:p.score.points,grade:p.score.grade},event.score)
assert.deepEqual(result.scoreAfter,event.score)
assert.deepEqual(result.scoreBefore,event.previousScore)
assert.equal(result.change,event.id)
assert.deepEqual(result.before,result.after)
assert.deepEqual(result.before,{orders:1,charges:1,events:1,height:p.throughHeight})
assert.ok(result.acked===true&&result.blockedWhileBehind===true&&result.promoteMs>0&&result.ackMs>=result.promoteMs)
console.log(JSON.stringify({protocol:p.name,verifiedEvent:event.id,previous:event.previousScore,score:event.score,
  signedPairMatches:true,drillRecordMatches:true}))
