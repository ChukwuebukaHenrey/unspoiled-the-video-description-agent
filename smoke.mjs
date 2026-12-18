import assert from 'node:assert/strict'
import {cues} from './policy.mjs'
const url='http://127.0.0.1:4317'
async function post(data){
 return fetch(url+'/evaluate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
}
for(const path of ['/','/style.css','/app.js','/export.js','/cues','/V0.jpg'])assert.equal((await fetch(url+path)).status,200)
assert.equal((await fetch(url+'/data/windows.json')).status,404)
assert.equal((await post({id:'V0',text:'<bad>'})).status,400)
const traces=new Set()
let speech=0
for(const c of cues){
 for(const [take,text] of Object.entries(c.takes)){
  const r=await post({id:c.id,text})
  assert.equal(r.status,200)
  const {trace,checks}=await r.json()
  traces.add(trace)
  assert.equal(checks.timing,take==='short')
  if(take==='short'&&!checks.dialogue)speech++
  const clip=await fetch(url+'/'+trace+'.mp4',{headers:{Range:'bytes=0-31'}})
  assert.equal(clip.status,206)
  assert.equal((await clip.arrayBuffer()).byteLength,32)
 }
}
assert.equal(speech,1)
assert.equal(traces.size,33)
console.log('33 renders, byte ranges and distinct trace IDs verified')
