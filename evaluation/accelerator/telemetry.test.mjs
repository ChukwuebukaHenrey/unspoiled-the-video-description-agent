import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {before,after,test} from 'node:test'
import * as S from '@sentry/node'
import {withRun,trace,tool} from '../../story-tools.mjs'
import {validateSpans,forwardSpans} from './telemetry.mjs'

const run=randomUUID(),traces=[],sent=[]
let spans,statusCode=200
const byOp=(items,op)=>items.find(s=>s.attributes['sentry.op'].value===op)
const chat=items=>byOp(items,'gen_ai.chat')
const change=(s,k,value)=>{s.attributes[k]={value,type:typeof value}}
before(async()=>{
 // Exercise the exact SDK shape and the job's collector. No network traffic.
 S.init({dsn:'https://stub@example.invalid/1',tracesSampleRate:1,defaultIntegrations:false,
  environment:'unspoiled-dev',release:'unspoiled@0.5.0',transport:()=>({
   async send(envelope){sent.push(envelope);return {statusCode}},async flush(){return true}
  })})
 await withRun(run,async()=>{
  for(const agent of ['Scene observer','Object tracking','Audio description director',
   'Object recheck','Action review','Action continuity']){
   await trace(agent,async root=>{
    traces.push(root.spanContext().traceId)
    if(agent==='Scene observer')await tool('inspect_change',async()=>{
     const model='Qwen3-VL-4B-Instruct-Q4_K_M'
     await S.startSpan({name:'chat '+model,op:'gen_ai.chat',attributes:{
      'gen_ai.operation.name':'chat','gen_ai.provider.name':'llama.cpp','gen_ai.request.model':model,
      'gen_ai.usage.input_tokens':128,'gen_ai.usage.output_tokens':12,
      'story.role':'primary','story.stage':'change','story.complete':true
     }},()=>{})
    })
    if(agent==='Action review')await tool('inspect_reach',()=>{},{'story.shot':3})
   })
  }
 })
 assert.equal(await S.flush(5000),true)
 const recorded=sent.splice(0).flatMap(([,group])=>group.flatMap(([h,b])=>h.type==='span'?b.items:[]))
 spans=JSON.parse(JSON.stringify(recorded))
})
after(()=>S.close(5000))

test('preserves original SDK IDs, timings, names and token counts with local v2 headers',async()=>{
 const clean=validateSpans(spans,traces,run)
 assert.equal(clean.length,9)
 assert.equal(await forwardSpans(clean),9)
 const groups=sent.splice(0)
 assert.deepEqual(groups.map(([h])=>h.trace.trace_id),traces)
 for(const [header,[[meta,payload]]] of groups){
  assert.equal(header.trace.public_key,'stub')
  assert.equal(meta.type,'span')
  assert.equal(payload.version,2)
  assert.equal(meta.item_count,payload.items.length)
  for(const {attributes,...span} of payload.items){
   const {attributes:old,...original}=spans.find(s=>s.span_id===span.span_id)
   assert.deepEqual(span,original)
   assert.equal(attributes['story.compute'].value,'kaggle')
   for(const key of Object.keys(old).filter(k=>k.startsWith('gen_ai.')))assert.deepEqual(attributes[key],old[key])
  }
 }
})

test('drops media, prose, credentials and out-of-vocabulary attributes even inside known fields',async()=>{
 const input=structuredClone(spans),item=chat(input)
 item.private='never_export'
 for(const key of ['story.unknown','story.reason','story.motion','story.steps','sentry.environment',
  'gen_ai.input.messages','gen_ai.output.messages','gen_ai.tool.arguments','authorization'])change(item,key,'never_export')
 item.attributes['story.role'].secret='never_export'
 const clean=validateSpans(input,traces,run)
 assert.throws(()=>{chat(clean).attributes.extra='never_export'})
 await assert.rejects(()=>forwardSpans(structuredClone(clean)))
 await forwardSpans(clean)
 assert.ok(!JSON.stringify(sent.splice(0)).includes('never_export'))
})

test('a missing boolean cannot become a positive evidence label or copy user text',()=>{
 for(const [tool,k,states] of [
  ['inspect_departure','story.actions_match',['disagree','agree']],
  ['inspect_exchange','story.verified',['unverified','verified']]
 ]){
  for(const value of [true,false,undefined,'true',1]){
   const input=structuredClone(spans),item=input.find(s=>s.name==='execute_tool inspect_reach')
   item.name='execute_tool '+tool
   change(item,'gen_ai.tool.name',tool)
   if(value!==undefined)change(item,k,value)
   change(item,'story.evidence_result','never_export')
   const result=validateSpans(input,traces,run).find(s=>s.name===item.name)
   assert.equal(result.attributes['story.evidence_result']?.value,typeof value==='boolean'?states[Number(value)]:undefined)
  }
 }
})

test('rejects missing, crossed, cyclic or invalid trace trees, operations and charges',()=>{
 const reject=mutate=>{
  const input=structuredClone(spans)
  mutate(input,chat(input))
  assert.throws(()=>validateSpans(input,traces,run),/Invalid GPU trace/)
 }
 reject(input=>input.pop())
 reject(input=>input.push(input[0]))
 reject((_,c)=>{c.parent_span_id=c.span_id})
 reject((_,c)=>{c.trace_id=traces[1]})
 reject((_,c)=>{c.start_timestamp=Infinity})
 reject((_,c)=>{c.end_timestamp=c.start_timestamp-1})
 reject((_,c)=>{c.name='unknown'})
 reject((_,c)=>change(c,'gen_ai.usage.input_tokens',-1))
 reject((_,c)=>change(c,'gen_ai.usage.output_tokens','unsupported'))
 reject((_,c)=>change(c,'story.role','review'))
 reject((_,c)=>change(c,'gen_ai.request.model','unknown'))
 reject(input=>change(byOp(input,'gen_ai.execute_tool'),'gen_ai.tool.name','unknown'))
 assert.throws(()=>validateSpans(spans,traces,randomUUID()))
 assert.throws(()=>validateSpans(spans,traces.toReversed(),run))
})

test('a failed receipt stops the send and is surfaced to the operator',async()=>{
 statusCode=429
 try{
  await assert.rejects(()=>forwardSpans(validateSpans(spans,traces,run)),/did not accept/)
  assert.equal(sent.splice(0).length,1)
 }finally{statusCode=200}
})
