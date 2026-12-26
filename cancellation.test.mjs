import test from 'node:test'
import assert from 'node:assert/strict'
import {oneAtATime} from './inference-queue.mjs'
import {complete} from './agent.mjs'

test('deletion aborts the current request without cancelling the next or calling a removed queued job',async t=>{
 const queue=oneAtATime()
 const active=new AbortController(),queued=new AbortController()
 const started=Promise.withResolvers()
 let sent=0
 t.mock.method(globalThis,'fetch',async (url,{signal})=>{
  if(++sent===1){
   started.resolve()
   return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  }
  assert(!signal.aborted)
  return Response.json({choices:[{message:{content:'YES'},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:1}})
 })
 const call=()=>complete({prompt:'test'},'test',1234)
 const first=queue(call,active.signal)
 await started.promise
 const second=queue(call,queued.signal),last=queue(call)
 const done=Promise.all([assert.rejects(first,{name:'AbortError'}),assert.rejects(second,{name:'AbortError'}),last])
 queued.abort()
 active.abort()
 assert.equal((await done)[2].value,'YES')
 assert.equal(sent,2)
})

test('cancelling a queued turn settles before the busy worker finishes without letting others jump ahead',async()=>{
 const queue=oneAtATime(),busy=Promise.withResolvers(),cancelled=new AbortController()
 const calls=[]
 const first=queue(()=>busy.promise)
 const middle=queue(()=>calls.push('cancelled'),cancelled.signal)
 const last=queue(()=>calls.push('last'))
 await Promise.resolve()
 cancelled.abort()
 try{
  await Promise.race([assert.rejects(middle,{name:'AbortError'}),new Promise((_,fail)=>setTimeout(()=>fail(Error('Still queued')),250))])
  assert.deepEqual(calls,[])
 }finally{busy.resolve();await Promise.all([first,last])}
 assert.deepEqual(calls,['last'])
})
