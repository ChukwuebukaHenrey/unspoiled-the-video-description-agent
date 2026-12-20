import test from 'node:test'
import assert from 'node:assert/strict'
import {createSession} from './progressive.mjs'
import {setTimeout as sleep} from 'node:timers/promises'

function fixture(t,overrides={}){
 const calls=[]
 const source={url:'ignored',stats:()=>({bytes:0}),close(){this.closed=true},interrupt(){}}
 const session=createSession({source,time:0,duration:7200,probeMedia:async()=>({duration:7200}),
  prepareWindow:async(_,{start,end})=>{
    calls.push(start)
    return {frames:[{at:start,image:'a'},{at:start+3,image:'b'}],gaps:[{start:start+4,end}]}
  },infer:async()=>({decision:'say',actor:'man',action:'picks_up',object:'bowl'}),
  fitSpeech:async({text,gaps})=>({start:gaps[0].start,end:gaps[0].start+2,text,audio:'test'}),
  ...overrides})
 t.after(()=>session.stop())
 return {session,calls,source}
}
async function until(fn){
 for(let i=0;i<200;i++){
  const state=fn()
  if(state)return state
  await sleep(5)
 }
 throw Error('Timed out')
}
test('a two-hour movie fills a bounded buffer, never queues duplicate or late audio and seeks safely',async t=>{
 const {session,calls,source}=fixture(t)
 const status=(time=0,extra={})=>session.status({time,...extra})
 await until(()=>status().through>=24)
 assert.deepEqual(calls,[0,8,16])
 const first=status()
 assert.equal(first.lines.length,1)
 assert.equal(first.state,'ready')
 assert.equal(first.lines[0].start,4)
 assert.deepEqual(session.completed(5.999),[])
 assert.deepEqual(session.completed(6),[{start:4,end:6,text:'A man picks up a bowl.'}])
 assert.deepEqual(session.completed(NaN),[])
 assert.equal(status(0,{known:[first.lines[0].id]}).lines.length,0)
 assert.equal(status(6).lines.length,0)
 status(7192,{seek:true})
 assert.deepEqual(session.completed(7192),[])
 await until(()=>status(7192).state==='ended')
 assert.equal(status(7192).lines[0].start,7196)
 const rewind=status(0,{seek:true})
 assert.equal(rewind.lines.length,0)
 assert.equal(rewind.through,0)
 await until(()=>status().through===24)
 assert.deepEqual(status().lines.map(l=>l.start),[4])
 session.stop()
 assert.deepEqual(session.completed(7200),[])
 assert.equal(source.closed,true)
})
test('seeking cancels the old job and blocks a response that ignores cancellation',async t=>{
 const gate=Promise.withResolvers()
 let old
 const {session}=fixture(t,{infer:async({signal})=>{
  if(!old){old=signal;await gate.promise}
  return {decision:'say',actor:'woman',action:'sits',object:'none'}
 }})
 await until(()=>old)
 session.status({time:104,seek:true})
 assert.ok(old.aborted)
 gate.resolve()
 await until(()=>session.status({time:104}).through>=120)
 const s=session.status({time:104})
 assert.ok(s.lines.every(e=>e.start>=104)&&s.lines.length>0)
})
test('corrupt timings, early statements and overlap are rejected independently of the model',async t=>{
 for(const [start,end] of [[2,3],[3,4],[7,9],[NaN,6]]){
  const {session}=fixture(t,{fitSpeech:async({text})=>({start,end,text,audio:'test'})})
  await until(()=>session.status({time:0}).through===24)
  assert.equal(session.status({time:0}).lines.length,0)
 }
})
test('ignores untrusted size hints, closes inaccessible media, and never exposes internal paths',async t=>{
 for(const probeMedia of [async()=>({duration:90}),async()=>{throw Error('/secret/movie.mp4')}]){
  const {session}=fixture(t,{probeMedia})
  await until(()=>session.status({time:0}).state==='error')
  assert.doesNotMatch(session.status({time:0}).error,/secret|movie.mp4/)
 }
})

test('one inference failure preserves nearby audio, two in a row give an accessible failure',async t=>{
 let call=0
 const {session}=fixture(t,{infer:async()=>{
  if(++call===2)throw Error('timed out')
  return {decision:'say',actor:'man',action:call===1?'rises':'walks',object:'none'}
 }})
 await until(()=>session.status({time:0}).through===24)
 const status=session.status({time:0})
 assert.equal(status.state,'ready')
 assert.equal(status.skips,1)
 assert.equal(status.failures,1)
 assert.deepEqual(status.lines.map(l=>l.start),[4,20])
 let failed=0
 const {session:offline}=fixture(t,{infer:async()=>{failed++;throw Error('offline')}})
 await until(()=>offline.status({time:0}).state==='error')
 assert.equal(failed,2)
 assert.match(offline.status({time:0}).error,/model|unavailable/i)
})
test('a slow request that finishes after the viewer moved on cannot publish a late line',async t=>{
 const busy=Promise.withResolvers()
 let entered=false
 const {session}=fixture(t,{fitSpeech:async({text,at})=>{
  if(at===3){entered=true;await busy.promise}
  return {start:at+1,end:at+2,text,audio:'test'}
 }})
 await until(()=>entered)
 session.status({time:28,playing:true})
 busy.resolve()
 await until(()=>session.status({time:28}).through>=40)
 const s=session.status({time:28})
 assert.ok(s.late===1&&s.skips>=1)
 assert.ok(s.lines.every(l=>l.start>=28))
 assert.deepEqual(session.completed(27),[])
})

test('automatic catch-up keeps past context, explicit seeks clear it immediately',async t=>{
 const {session}=fixture(t)
 await until(()=>session.status({time:0}).through===24)
 const first=session.completed(6)
 assert.equal(first.length,1)
 session.status({time:48,playing:true})
 await until(()=>session.status({time:48,playing:true}).through>=64)
 assert.deepEqual(session.completed(48),first)
 session.status({time:17,seek:true})
 assert.deepEqual(session.completed(48),[])
})
test('browser clock slightly past the final media frame never wedges the waiting player',async t=>{
 const {session,calls}=fixture(t,{duration:72.5,time:72,probeMedia:async()=>({duration:71.2})})
 await until(()=>session.status({time:72}).state==='ended')
 const terminal=session.status({time:72})
 assert.ok(terminal.from<=terminal.through&&terminal.through<=terminal.duration)
 assert.equal(terminal.through,71.2)
 assert.deepEqual(calls,[])
})

test('cold local models wait for readiness, without consuming the scene or sending its frames twice',async()=>{
 const {waitForModel}=await import('./progressive.mjs')
 let calls=0,pauses=0
 const options={poll:async()=>({status:++calls<3?503:200}),delay:async()=>pauses++}
 const signal=new AbortController().signal
 assert.equal(await waitForModel(18821,signal,options),2)
 assert.equal(pauses,2)
 assert.equal(calls,3)
 const abort=new AbortController()
 await assert.rejects(()=>waitForModel(18821,abort.signal,{
  poll:async()=>({status:503}),delay:async()=>abort.abort()
 }),{name:'AbortError'})
 calls=0
 await assert.rejects(()=>waitForModel(18821,signal,{
  poll:async()=>{calls++;return {status:503}},delay:async()=>{}
 }),/unavailable/i)
 assert.ok(calls>1&&calls<=90)
})

test('busy dialogue avoids model calls and preserves earlier completed lines across unobserved footage',async t=>{
 let calls=0
 const {session}=fixture(t,{
  prepareWindow:async(_,{start,end})=>({
   frames:[{at:start,image:'a'},{at:start+4,image:'b'}],
   gaps:start===8?[{start:8,end:12.19},{start:15.85,end:16}]:[{start:start+4,end}]
  }),
  infer:async()=>{calls++;return {decision:'say',actor:'person',action:'sits',object:'none'}}
 })
 await until(()=>session.status({time:0}).through===24)
 assert.equal(calls,2)
 assert.equal(session.status().noGap,1)
 assert.equal(session.status().failures,0)
 assert.equal(session.completed(15).length,1)
 assert.equal(session.completed(24).length,2)
})


test('shot selection delays narration until the last observation used to make the choice',async t=>{
 const floors=[],requests=[]
 const {session}=fixture(t,{time:0,prepareShotWindow:async(_,{start,end,seekFloor})=>{
  floors.push(seekFloor)
  const fallback=start===0?0:1
  return {cut:true,frames:[{at:start-fallback,image:'a'},{at:start+2,image:'b'}],
   gaps:[{start:start+2,end}],observedThrough:start+5}
 },fitSpeech:async({text,at})=>{
  requests.push(at)
  return {start:at,end:at+1,text,audio:'test'}
 }})
 await until(()=>session.status({time:0}).through>=24)
 assert.deepEqual(floors,[0,0,0])
 assert.deepEqual(requests,[5,13,21])
 assert.deepEqual(session.completed(5.99),[])
 assert.equal(session.completed(6).length,1)
 assert.deepEqual(session.status({time:0}).lines.map(l=>l.start),requests)
})
test('a shot cannot read before the seek or use a future observation',async t=>{
 for(const [first,observedThrough] of [[7,13],[8,16],[8,9],[8,NaN]]){
  let called=0
  const {session}=fixture(t,{time:8,prepareShotWindow:async()=>({
   frames:[{at:first,image:'a'},{at:10,image:'b'}],observedThrough,gaps:[{start:12,end:16}]
  }),infer:async()=>{called++;return {decision:'quiet'}}})
  await until(()=>session.status({time:8}).state==='error')
  assert.equal(called,0)
 }
})
