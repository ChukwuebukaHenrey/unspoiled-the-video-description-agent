import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import * as S from '@sentry/node'
import {createSession} from './progressive.mjs'

test('a buffer pause is a missed playback deadline even when the next poll says paused',async t=>{
 const spans=[]
 S.init({dsn:'https://local@example.invalid/1',tracesSampleRate:1,defaultIntegrations:false,
  transport:()=>({async send([,items]){
   for(const [header,span] of items)if(header.type==='span')spans.push(...(span.items??[span]))
   return {statusCode:200}
  },async flush(){return true}})})
 t.after(()=>S.close(2000))
 const blocked=Promise.withResolvers(),resume=Promise.withResolvers()
 const session=createSession({duration:32,time:0,source:{url:'private',stats:()=>({bytes:0}),close(){}},
  probeMedia:async()=>({duration:32}),prepareWindow:async(_,{start})=>{
   if(start===16){blocked.resolve();await resume.promise}
   return {frames:[{at:start,image:'a'},{at:start+4,image:'b'}],gaps:[]}
  }})
 try{
  await blocked.promise
  const poll=(time,playing,waits)=>session.status({time,playing,playback:{waits,finished:0,interrupted:0}})
  poll(15,true,0)
  poll(16.025,false,1)
  resume.resolve()
  for(let i=0;i<100&&session.status().through<32;i++)await delay(10)
  assert.equal(session.status().through,32)
  await S.flush(2000)
  const attr=(s,k)=>s.attributes['progressive.'+k]?.value
  const windows=spans.filter(s=>s.name==='invoke_agent Progressive description').sort((a,b)=>attr(a,'start')-attr(b,'start'))
  assert.deepEqual(windows.map(s=>attr(s,'missed_deadline')),[false,false,true,false])
  assert.deepEqual(windows.map(s=>attr(s,'held_playback')),[false,false,true,false])
 }finally{resume.resolve();session.stop()}
})
