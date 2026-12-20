import assert from 'node:assert/strict'
import test from 'node:test'
import {createProgressiveAgent} from './progressive-agent.mjs'

const chunk = (start, cut = false) => ({
  frames:[0,2,4].map(n=>({at:start+n,image:'jpeg'+(start+n)})), cut
})
const answer = (action, object='none', actor='person', decision='say') =>
  JSON.stringify({decision,actor,action,object})
const walk=answer('walks')
const lift=answer('lifts','bowl','man')
const quiet='{"decision":"quiet"}'

test('narration uses exactly the observed frames and is anchored at the last one',async()=>{
 const steps=[]
 const agent=createProgressiveAgent({tool:(name,fn)=>{steps.push(name);return fn()},infer:async req=>{
  assert.equal(req.model,'4B')
  assert.deepEqual(req.images,['jpeg0','jpeg2','jpeg4'])
  assert.equal(req.maxTokens,48)
  assert.match(req.responseGrammar,/root ::=/)
  return lift
 }})
 const result=await agent.processChunk(chunk(0))
 assert.equal(result.action,'narrate')
 assert.deepEqual(result.events,[{at:4,text:'A man lifts a bowl.'}])
 assert.equal(result.reviewed,false)
 assert.ok(steps.includes('observe'))
 assert.doesNotMatch(JSON.stringify(agent.snapshot()),/jpeg/)
})

test('the agent asks for one independent recheck, suppressing conflicts and unsupported guesses',async()=>{
 const tentative=answer('lifts','bowl','man','check')
 for(const [second,accept] of [[lift,true],[walk,false],[quiet,false],[tentative,false],[answer('lifts','cup','man'),false]]){
  let calls=0
  const agent=createProgressiveAgent({infer:()=>tentative,review:req=>{
   calls++
   assert.equal(req.model,'9B')
   assert.equal(req.stage,'inspect')
   assert.ok(!req.prompt.includes(tentative))
   return second
  }})
  const result=await agent.processChunk(chunk(0))
  assert.equal(calls,1)
  assert.equal(result.reviewed,true)
  assert.equal(result.events.length,Number(accept))
 }
})

test('no narration on malformed or unsafe output, a quiet shot, errors or unsupported evidence',async()=>{
 for(const value of [quiet,'{"decision":"cut"}','{"decision":"say","text":"It is Bruce."}',answer('will_die'),
    answer('walks','none','Maya'),answer('lifts'),answer('pours','the poison'),answer('sits','bowl'),null,'not JSON']){
   const agent=createProgressiveAgent({infer:()=>value})
   assert.deepEqual((await agent.processChunk(chunk(0))).events,[])
 }
 const agent=createProgressiveAgent({infer:()=>{throw new Error('private')}})
 const failed=await agent.processChunk(chunk(0))
 assert.equal(failed.action,'noop')
 assert.doesNotMatch(JSON.stringify(failed),/private/)
})

test('history survives serialization, expires, suppresses repeats and clears across cuts',async()=>{
 const agent=createProgressiveAgent({infer:()=>lift})
 await agent.processChunk(chunk(0))
 const copy=createProgressiveAgent({state:JSON.parse(JSON.stringify(agent.snapshot())),infer:()=>lift})
 assert.equal((await copy.processChunk(chunk(8))).events.length,0)
 assert.equal((await copy.processChunk(chunk(16,true))).events.length,1)
 assert.equal((await copy.processChunk(chunk(100))).events.length,1)
 const cold=createProgressiveAgent({state:{lastAt:1,recent:[{at:2,text:'hidden secret'}]},infer:req=>{
   assert.doesNotMatch(req.prompt,/hidden secret/)
   return quiet
 }})
 await cold.processChunk(chunk(8))
})

test('ordered evidence only, no stale chunks, no motion on identical frames',async()=>{
 let calls=0
 const agent=createProgressiveAgent({infer:()=>{calls++;return walk}})
 for(const frames of [[],[{at:0,image:'x'}],[{at:2,image:'x'},{at:1,image:'y'}],
    [{at:0,image:'x'},{at:NaN,image:'y'}],[{at:0,image:'x'},{at:1,image:'x'}]]){
   assert.equal((await agent.processChunk({frames})).events.length,0)
 }
 assert.equal(calls,0)
 await agent.processChunk(chunk(8))
 assert.equal((await agent.processChunk(chunk(0))).events.length,0)
 assert.equal(calls,1)
})

test('cancellation prevents publication and preserves prior state',async()=>{
 const controller=new AbortController()
 const agent=createProgressiveAgent({infer:()=>{controller.abort();return walk}})
 const before=agent.snapshot()
 await assert.rejects(agent.processChunk({...chunk(0),signal:controller.signal}),{name:'AbortError'})
 assert.deepEqual(agent.snapshot(),before)
})

test('the last cut drops earlier views and clears both actor and object context',async()=>{
 const calls=[]
 const agent=createProgressiveAgent({infer:req=>{calls.push(req);return lift}})
 await agent.processChunk(chunk(0))
 const second=chunk(8)
 second.frames[1].cut=true
 assert.equal((await agent.processChunk(second)).action,'narrate')
 assert.deepEqual(calls[1].images,['jpeg10','jpeg12'])
 assert.ok(!calls[1].prompt.includes('A man lifts a bowl.'))
 const tail=chunk(16)
 tail.frames.at(-1).cut=true
 assert.equal((await agent.processChunk(tail)).action,'noop')
 assert.equal(calls.length,2)
 assert.deepEqual(agent.snapshot().recent,[])
})

test('overlapping calls cannot insert newer evidence into a pending decision',async()=>{
 const {promise,resolve}=Promise.withResolvers()
 const agent=createProgressiveAgent({infer:()=>promise})
 const first=agent.processChunk(chunk(0))
 await assert.rejects(agent.processChunk(chunk(8)),/in order/)
 resolve(walk)
 assert.equal((await first).events[0].at,4)
})

test('a single model may request a focused second look once only',async()=>{
 const calls=[]
 const agent=createProgressiveAgent({infer:req=>{
  calls.push(req)
  return req.stage==='observe'?answer('lifts','bowl','man','check'):lift
 }})
 const result=await agent.processChunk(chunk(0))
 assert.equal(result.events[0].text,'A man lifts a bowl.')
 assert.deepEqual(calls.map(r=>r.model),['4B','4B'])
 assert.deepEqual(calls.map(r=>r.stage),['observe','inspect'])
})

test('plural subjects and long object labels keep a short, speakable line', async()=>{
 for(const [input,line] of [
  [answer('crouches','none','people'),'Two people crouch.'],
  [answer('brings_to_mouth','receiver','person'),'A person raises a receiver to their mouth.'],
  [answer('brings_to_mouth','bowl','rabbit'),'A rabbit raises a bowl to its mouth.']
 ]){
   const agent=createProgressiveAgent({infer:()=>input})
   const {events}=await agent.processChunk(chunk(0))
   assert.equal(events[0].text,line)
   assert.ok(line.split(' ').length<=8)
 }
})
