import test from 'node:test'
import assert from 'node:assert/strict'
import {benchmark} from './kaggle.mjs'
import {gpuFolders,gpuSegments,verifyProvider} from './telemetry.mjs'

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
test('Modal and Colab use the pinned samples and isolated run output for both films',()=>{
 for(const film of ['full','feature']){
  const media='.local/progressive-gpu/'+film
  assert.deepEqual(gpuFolders(film),{media,output:media})
  assert.deepEqual(gpuFolders(film,'modal'),{media,output:'.local/progressive-modal/'+film})
  assert.deepEqual(gpuFolders(film,'colab'),{media,output:'.local/progressive-colab/'+film})
 }
 assert.throws(()=>gpuFolders('../full','modal'))
 assert.throws(()=>gpuFolders('full','unknown'))
 assert.throws(()=>gpuFolders('revision','modal'))
 assert.throws(()=>gpuFolders('repeat','colab'))
 assert.throws(()=>gpuFolders('full','colab/../modal'))
 assert.equal(gpuFolders('repeat').output,'.local/progressive-gpu/repeat')
})

test('provider labels stay fixed across retries and cannot be overridden in model spans',()=>{
 const clone=structuredClone(job)
 for(const s of clone.spans)s.attributes['progressive.compute']='private-photo'
 for(const provider of ['modal','colab']){
  const groups=gpuSegments(clone,provider)
  assert.deepEqual(groups,gpuSegments(clone,provider))
  assert.doesNotMatch(JSON.stringify(groups),/private-photo/)
  assert.ok(groups.flat().every(s=>s.attributes['progressive.compute'].value===provider))
 }
 assert.ok(gpuSegments(clone).flat().every(s=>s.attributes['progressive.compute'].value==='kaggle'))
 assert.throws(()=>gpuSegments(clone,'private-photo'))
})

test('legacy Kaggle reports remain valid and missing or mismatched Modal and Colab tags fail closed',()=>{
 const report=provider=>({accelerator:{provider}})
 assert.doesNotThrow(()=>verifyProvider(report()))
 assert.doesNotThrow(()=>verifyProvider(report('kaggle')))
 for(const provider of ['modal','colab']){
  assert.doesNotThrow(()=>verifyProvider(report(provider),provider))
  assert.throws(()=>verifyProvider(report(provider)))
  for(const wrong of [undefined,'kaggle',null,'other','modal','colab']){
   if(wrong!==provider)assert.throws(()=>verifyProvider(report(wrong),provider))
  }
 }
 for(const accelerator of [null,'colab',[],false])assert.throws(()=>verifyProvider({accelerator}))
 assert.throws(()=>verifyProvider(report('other'),'other'))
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
