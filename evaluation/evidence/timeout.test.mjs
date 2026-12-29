import test from 'node:test'
import assert from 'node:assert/strict'


test('A timed out observer holds the draft and preserves a trace with unknown usage',async t=>{
 const previous=process.env.SENTRY_DSN
 delete process.env.SENTRY_DSN
 t.after(()=>{if(previous!==undefined)process.env.SENTRY_DSN=previous})
 const {agentReview}=await import('../../pipeline.mjs')
 const {flush}=await import('@sentry/node')
 let n=0
 const calls=[]
 t.mock.method(globalThis,'fetch',async()=>{
  if(n++)throw new DOMException('Timed out','TimeoutError')
  return Response.json({choices:[{message:{content:'motion'},finish_reason:'stop'}],
   usage:{prompt_tokens:10,completion_tokens:1,total_tokens:11}})
 })
 const shot={id:'C1',project:'fixture',start:0,gap:2,speech:2,name:''}
 const review=await agentReview(shot,'A woman waves.',1,{
  images:()=>['start','middle','end'],onCall:c=>calls.push(c)
 })
 assert.equal(review.action,'HOLD')
 assert.equal(review.reason,'incomplete')
 assert.match(review.trace,/^[0-9a-f]{32}$/)
 assert.deepEqual(review.steps,['limits','motion'])
 assert.equal(calls.length,2)
 assert.equal(calls.at(-1).timeout,true)
 assert.equal(calls.at(-1).usage,null)
 await flush(5000)
})
