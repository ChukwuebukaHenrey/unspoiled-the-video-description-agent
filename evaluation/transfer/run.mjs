// Sequential HTTP replay. Only the judge receives a proposed line.
// Use a fresh folder under .local. Its upload receipt is a private capability.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const [movie,folder,port='4317']=process.argv.slice(2)
assert(/^\d{2,5}$/.test(port)&&/^\.local\/[a-z0-9_-]+$/i.test(folder))
const body=fs.readFileSync(movie)
assert.equal(createHash('sha256').update(body).digest('hex'),'af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df')
const app='http://127.0.0.1:'+port
fs.mkdirSync(folder,{mode:0o700})
const upload=await fetch(app+'/upload',{method:'POST',body,headers:{'Content-Type':'video/mp4',
 'X-Policy':encodeURIComponent(JSON.stringify({name:'Sintel'}))}})
assert.equal(upload.status,201)
const registration=await upload.json()
fs.writeFileSync(folder+'/upload.json',JSON.stringify(registration),{mode:0o600})
const project=registration.id
const {cues}=await (await fetch(app+'/projects/'+project)).json()
const log=row=>{
 console.log(row.id,row.label,row.step,row.error||row.status||row.action||row.seconds,row.trace)
 fs.appendFileSync(folder+'/results.jsonl',JSON.stringify(row)+'\n')
}
async function trial(cue,label,draft){
 const {id,start,gap}=cue
 async function post(step,data){
  const begin=performance.now()
  try{
   const response=await fetch(app+'/'+step,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,project,...data}),signal:AbortSignal.timeout(600000)})
   if(!response.ok)throw Error()
   const result=await response.json()
   log({id,label,step,start,gap,wall:Math.round(performance.now()-begin)/1000,...result})
   return result
  }catch(err){
   log({id,label,step,start,gap,error:err.name})
   process.exitCode=1
  }
 }
 const render=await post('evaluate',{live:!draft,text:draft||'',voice:'classic'})
 if(!render)return
 if(Object.values(render.checks).every(Boolean))await post('review',{text:render.text})
 else assert.deepEqual(fs.readFileSync('.local/'+project+'/'+render.trace+'.mp4'),fs.readFileSync('.local/'+project+'/'+id+'.mp4'))
 await post('agent',{text:render.text,trace:render.trace})
}
for(const cue of cues)await trial(cue,'live')
const bowl=cues.find(c=>c.start>=17&&c.start<18)
assert(bowl)
await trial(cues[0],'protected','Sintel sits.')
await trial(cues[1],'long','A woman sits by the fire while a man slowly brings a bowl all the way over to her with both hands.')
await trial(bowl,'receive','She takes the bowl.')
await trial(bowl,'reverse','She returns the bowl.')
