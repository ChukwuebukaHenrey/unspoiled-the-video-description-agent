import test from 'node:test'
import assert from 'node:assert/strict'
import {benchmark} from './kaggle.mjs'

const windowAt=index=>({
  start:index*8,end:index*8+8,
  frames:[0,2,4].map(n=>({at:index*8+n,image:'personal-frame-'+(index*8+n)}))
})
const sample=Array.from({length:12},(_,i)=>windowAt(i))

test('rolling agent uses ordered windows, a single reviewer, UTC trace parents and usage only',async()=>{
  let calls=0
  const transport=async(url,options)=>{
    const body=JSON.parse(options.body)
    assert.equal(body.temperature,0)
    assert.equal(body.max_tokens,48)
    assert.match(body.grammar,/root ::=/)
    assert.equal(body.messages[0].content.filter(c=>c.type==='image_url').length,3)
    assert.match(url,/^http:\/\/127\.0\.0\.1:(?:18821|18742)\//)
    const decision=++calls===1?'check':calls===2?'say':'quiet'
    const content=JSON.stringify(decision==='quiet'?{decision}:{decision,actor:'man',action:'lifts',object:'bowl'})
    return Response.json({usage:{prompt_tokens:400,completion_tokens:11},
      choices:[{finish_reason:'stop',message:{content}}]})
  }
  const job=await benchmark(sample,{transport})
  assert.equal(job.traces.length,6)
  assert.equal(job.windows.length,12)
  assert.equal(job.windows[0].reviewed,true)
  assert.equal(job.windows[0].events[0].text,'A man lifts a bowl.')
  assert.equal(job.windows.at(-1).deadline,104)
  assert.equal(job.spans.filter(s=>s.op==='gen_ai.chat').length,13)
  for(const span of job.spans){
    assert.ok(job.traces.includes(span.trace_id))
    assert.ok(span.start_timestamp>1_700_000_000 && span.start_timestamp<=span.end_timestamp)
    if(span.parent_span_id)assert.ok(job.spans.some(s=>s.span_id===span.parent_span_id &&
      s.trace_id===span.trace_id && s.start_timestamp<=span.start_timestamp && s.end_timestamp>=span.end_timestamp))
    if(span.op==='gen_ai.chat')assert.equal(span.attributes['gen_ai.usage.input_tokens'],400)
  }
  assert.doesNotMatch(JSON.stringify(job.spans),/bowl|personal-frame|data:image|root ::=/)
})

test('a malformed sequence or a frame from a later window is rejected before inference',async()=>{
  const copy=structuredClone(sample)
  copy.at(-1).frames[0].at+=8
  let calls=0
  for(const invalid of [copy,sample.toReversed(),sample.slice(0,1)]){
    await assert.rejects(()=>benchmark(invalid,{transport:()=>calls++}))
  }
  assert.equal(calls,0)
})

test('the first CUDA request can take over 100 seconds before the model is warm',async t=>{
  const deadlines=[]
  t.mock.method(AbortSignal,'timeout',milliseconds=>{
    deadlines.push(milliseconds)
    return new AbortController().signal
  })
  const transport=async()=>Response.json({usage:{prompt_tokens:300,completion_tokens:7},
    choices:[{finish_reason:'stop',message:{content:'{"decision":"quiet"}'}}]})
  await benchmark(sample,{transport})
  assert.ok(deadlines.length===sample.length&&deadlines.every(ms=>ms>=145000&&ms<=180000))
})

test('88-minute film retains all 662 windows, the partial tail, and full review spans within the private report limit',async()=>{
 const film=Array.from({length:662},(_,i)=>windowAt(i))
 film.at(-1).end=5291.84
 film.at(-1).frames.pop()
 let calls=0
 const transport=async(url,options)=>{
  const parts=JSON.parse(options.body).messages[0].content
  calls++
  const inspect=url.includes(':18742')
  if(calls>1322)assert.equal(parts.length,3)
  const content=JSON.stringify({decision:inspect?'say':'check',actor:'woman',
    action:['reaches_for','picks_up','puts_down'][Math.floor((calls-1)/2)%3],object:'receiver'})
  return Response.json({usage:{prompt_tokens:999,completion_tokens:45},
   choices:[{finish_reason:'stop',message:{content}}]})
 }
 const job=await benchmark(film,{transport})
 assert.equal(calls,1324)
 assert.equal(job.windows.at(-1).events[0].at,5290)
 assert.equal(job.windows.at(-1).end,5291.84)
 assert.ok(Buffer.byteLength(JSON.stringify(job))<1_960_000)
 const {gpuSegments}=await import('./telemetry.mjs')
 assert.equal(gpuSegments(job).flat().length,job.spans.length)
 const bad=structuredClone(film)
 bad.at(-1).frames.push({at:5292,image:'early-reveal'})
 await assert.rejects(()=>benchmark(bad,{transport}))
 assert.equal(calls,1324)
})
