import test from 'node:test'
import assert from 'node:assert/strict'
import {describeRun} from './brief.mjs'

const sample={gpu:{sections:662,setup:69,analysis:3510,measured:{p95:9.1,overEight:18},
 proposals:91,failed:2,traces:['private']},quality:{audited:36,specific:10,opportunities:20,
 vague:3,unverified:1,priorAcrossCuts:0,details:['private']}}

test('missing GPU clocks and missing speech fits never become a pass',()=>{
 assert.match(describeRun('feature',{}),/Awaiting/)
 const partial=describeRun('feature',sample)
 assert.match(partial,/awaiting speech/i)
 assert.doesNotMatch(partial,/private|on time/)
 assert.throws(()=>describeRun('feature',{...sample,gpu:{...sample.gpu,analysis:'private'}}))
})

test('explicit Modal results get a fixed label and never print remote metadata',()=>{
 const text=describeRun('feature',{...sample,gpu:{...sample.gpu,provider:'modal',metadata:'private'}})
 assert.match(text,/His Girl Friday \(Modal\)/)
 assert.doesNotMatch(text,/private/)
 assert.doesNotMatch(describeRun('feature',sample),/Modal/)
})

test('separate projections, failures and sampled recall from playback and full-film accuracy',()=>{
 const timing={fitted:20,twoPreparedSections:{startup:31.52,lateWindows:41,lateLines:3,deliverable:17,worstDelay:5.8}}
 const text=describeRun('feature',{...sample,delivery:timing})
 for(const required of ['36','10 of 20','17 on time','3 late','41','31.52','2 unavailable','projection'])assert.ok(text.includes(required),required)
 assert.doesNotMatch(text,/private/)
 assert.throws(()=>describeRun('feature',{...sample,delivery:{...timing,fitted:19}}))
})

test('warm Modal playback projections distinguish model transfer from browser jitter',()=>{
 const timing={fitted:20,twoPreparedSections:{startup:31.52,lateWindows:41,lateLines:3,deliverable:17,worstDelay:5.8}}
 const text=describeRun('feature',{...sample,gpu:{...sample.gpu,provider:'modal',warmStart:true},delivery:timing})
 assert.match(text,/already warm/)
 assert.match(text,/model round trips/)
 assert.doesNotMatch(text,/GPU setup took|excludes transfer/)
})

test('Colab identifies in-notebook timings even before speech projections are available',()=>{
 const gpu={...sample.gpu,provider:'colab',metadata:'private'}
 const timing={fitted:20,twoPreparedSections:{startup:31.52,lateWindows:41,lateLines:3,deliverable:17,worstDelay:5.8}}
 for(const delivery of [undefined,timing]){
  const text=describeRun('feature',{...sample,gpu,delivery})
  assert.match(text,/His Girl Friday \(Colab\)/)
  assert.match(text,/Browser transfer and network latency were not measured/)
  assert.doesNotMatch(text,/Modal|model round trips|private/)
 }
})
