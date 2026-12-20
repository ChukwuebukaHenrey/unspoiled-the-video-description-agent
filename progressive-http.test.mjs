import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {progressiveHandler} from './progressive-http.mjs'

test('Movie controls need same-site, bounded bodies and an active capability',async()=>{
 let cleared=0,now=0
 const handler=progressiveHandler({now:()=>now,source:async size=>({
   url:'private',stats:()=>({bytes:0}),poll:async()=>({request:'b'.repeat(32),start:0,end:size}),
   accept:(key,data)=>data.length===4&&key==='b'.repeat(32),close:()=>cleared++,interrupt(){}}),
   media:{source:()=>{throw Error('Never override the active byte bridge')},
    probeMedia:async()=>({duration:8200}),prepareWindow:async()=>({frames:[],gaps:[]})}})
 async function post(route,data,overrides={}){
  const raw=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))
  const req=Readable.from([raw])
  Object.assign(req,{method:'POST',url:'/progressive/'+route,headers:{'content-type':'application/json',...overrides}})
  return handler(req,null,(_,status,body)=>({status,...body}))
 }
 const input={size:8*1024**3,time:50,duration:8200}
 assert.equal((await post('start',input,{'sec-fetch-site':'cross-site'})).status,403)
 for(const obj of [{size:-1},{size:2.3},{time:8300},{duration:'42'},{time:-10},{duration:100000}]){
  assert.equal((await post('start',{...input,...obj})).status,400)
 }
 const {id,trace}=await post('start',input)
 assert.deepEqual(handler.completed('unknown',8200),[])
 assert.deepEqual(handler.completed(id,10),[])
 assert.match(id,/^[0-9a-f]{32}$/)
 assert.match(trace,/^[0-9a-f]{32}$/)
 assert.equal((await post('status',{id,time:43.23,known:['X']})).status,400)
 assert.equal((await post('status',{id,time:60,known:[]})).status,200)
 const playback={finished:8,interrupted:3,waits:7}
 assert.equal((await post('status',{id,time:60,playback})).status,200)
 for(const bad of [null,{},[0,1,2],{...playback,finished:-1},{...playback,waits:1.2},
  {...playback,interrupted:1000001},{...playback,ignored:'private data'}]){
  assert.equal((await post('status',{id,time:60,playback:bad})).status,400)
 }
 const {request}=await post('read',{id})
 const header={'content-type':'application/octet-stream','x-session':id,'x-request':request}
 assert.equal((await post('data',Buffer.from('xxxx'),header)).status,200)
 assert.equal((await post('data',Buffer.alloc(524289),header)).status,413)
 assert.equal((await post('data',Buffer.from('xxx'),header)).status,409)
 assert.equal((await post('status',{id:'c'.repeat(32),time:1})).status,404)
 // A bad counter must never prevent the user from revoking permission.
 assert.equal((await post('stop',{id,playback:{finished:'not a count'}})).status,200)
 assert.equal((await post('status',{id,time:1})).status,404)
 assert.equal(cleared,1)
 const second=await post('start',input)
 now+=92000
 assert.equal((await post('read',{id:second.id})).status,404)
 assert.equal(cleared,2)
 const third=await post('start',input)
 handler.revoke(null)
 assert.equal(cleared,2)
 handler.revoke(third.id)
 handler.revoke(third.id)
 assert.equal(cleared,3)
 assert.equal((await post('read',{id:third.id})).status,404)
 assert.equal((await post('data',Buffer.from('xxxx'),{...header,'x-session':third.id})).status,404)
})
