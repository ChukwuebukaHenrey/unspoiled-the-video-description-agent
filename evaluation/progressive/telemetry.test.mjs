import test from 'node:test'
import assert from 'node:assert/strict'
import {benchmark} from './kaggle.mjs'
import {gpuSegments} from './telemetry.mjs'

const source=Array.from({length:6},(_,i)=>({start:8*i,end:8*i+8,
 frames:[0,2,4].map(t=>({at:8*i+t,image:'private-photo-'+t}))}))
const job=await benchmark(source,{transport:async()=>Response.json({
 usage:{prompt_tokens:112,completion_tokens:14},
 choices:[{finish_reason:'stop',message:{content:'{"decision":"quiet"}'}}]})})
test('preserve real GPU clocks and model usage, strip all unrecognized metadata',()=>{
 const clone=structuredClone(job)
 for(const s of clone.spans)s.attributes['gen_ai.input.messages']='private-photo'
 const groups=gpuSegments(clone)
 assert.equal(groups.length,6)
 assert.equal(groups.flat().length,clone.spans.length)
 assert.ok(!JSON.stringify(groups).includes('private-photo'))
 for(const [i,g] of groups.entries()){
  assert.equal(g[0].trace_id,job.traces[i])
  assert.ok(g[0].is_segment)
  assert.equal(g.at(-1).attributes['gen_ai.usage.input_tokens'].value,112)
  assert.equal(g[0].end_timestamp,job.spans.find(s=>s.span_id===g[0].span_id).end_timestamp)
 }
})
test('reject forged tool names, cross-segment parents, impossible times or usage',()=>{
 for(const edit of [
  x=>{x.spans[2].name='dump private context'},
  x=>{x.spans[1].parent_span_id=x.spans.at(-1).span_id},
  x=>{x.spans[3].attributes['gen_ai.usage.output_tokens']=-9},
  x=>{x.spans[2].end_timestamp+=1000},
  x=>{x.spans[2].span_id=x.spans[3].span_id},
  x=>{x.traces[0]=x.traces[1]},
  x=>{x.windows[3].start++}
 ]){
  const clone=structuredClone(job)
  edit(clone)
  assert.throws(()=>gpuSegments(clone))
 }
})
