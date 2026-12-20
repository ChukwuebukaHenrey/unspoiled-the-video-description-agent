// Read a licensed file through the exact browser byte bridge and live API.
// This local smoke check stops after covering the first two requested windows.
import {openAsBlob} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {serveMovie} from '../../public/movie-source.js'
const api=new URL(process.env.APP_URL||'http://127.0.0.1:4317')
assert.ok(['127.0.0.1','localhost'].includes(api.hostname))
const file=await openAsBlob('.local/transfer/sintel.mp4')
const controller=new AbortController()
const began=performance.now()
let transferred=0
async function request(path,init){
 if(path.endsWith('/data'))transferred+=init.body.size
 const response=await fetch(new URL(path,api),init)
 return response
}
async function post(route,payload){
 const res=await request('/progressive/'+route,{method:'POST',headers:{'content-type':'application/json'},
  signal:AbortSignal.timeout(20000),body:JSON.stringify(payload)})
 assert.ok(res.ok,route+' '+res.status)
 return res.json()
}
const time=Number(process.argv[2]||120)
const {id,trace}=await post('start',{duration:888.061,size:file.size,time})
console.log(JSON.stringify({stage:'open',trace,bytes:file.size}))
const transfer=serveMovie(file,id,controller.signal,request)
const known=new Set(),seen=new Set()
try{
 const goal=Math.min(888,Math.floor(time/8)*8+16)
 for(;;){
  const data=await post('status',{id,time,playing:false,known:[...known]})
  const {state,windows,from,through,trace,lines,skips,late}=data
  for(const line of lines){
   assert.ok(line.start>=time&&line.end<=through&&line.end>line.start&&!known.has(line.id))
   assert.equal(Buffer.from(line.audio,'base64').toString('ascii',0,4),'RIFF')
   known.add(line.id)
  }
  const key=trace+':'+windows+':'+state
  if(!seen.has(key)){
   console.log(JSON.stringify({state,windows,from,through,trace,skips,late,
    lines:lines.map(({start,end,text})=>({start,end,text})),seconds:(performance.now()-began)/1000,transferred}))
   seen.add(key)
  }
  assert.notEqual(state,'error')
  assert.ok(performance.now()-began<570000)
  if(through>=goal)break
  await sleep(750)
 }
 assert.ok(transferred>0&&transferred<file.size)
 const earlier=await post('status',{id,time:0,seek:true,playing:false})
 assert.equal(earlier.lines.length,0)
 assert.equal(earlier.through,0)
}finally{
 controller.abort()
 await post('stop',{id})
 await transfer
}
