// Send only the licensed excerpt, draft, and server-issued render receipt to the editor.
// Score separately so there is no answer key in a model request.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import cases from './cases.json' with {type:'json'}

const [path,folder,port='4317',existing,mode]=process.argv.slice(2)
assert.ok(!mode||mode==='swap')
assert(/^\.local\/[a-z0-9_-]+$/i.test(folder)&&/^\d{2,5}$/.test(port))
const video=fs.readFileSync(path)
const digest=buf=>createHash('sha256').update(buf).digest('hex')
assert.equal(digest(video),'af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df')
const app='http://127.0.0.1:'+port
fs.mkdirSync(folder,{mode:0o700})
async function upload(){
 if(existing){
  assert(/^\.local\/[a-z0-9_-]+$/i.test(existing))
  const registration=JSON.parse(fs.readFileSync(existing+'/upload.json'))
  assert.match(registration.id,/^[a-f0-9]{32}$/)
  assert.ok(fs.existsSync('.local/'+registration.id+'/project.json'))
  fs.writeFileSync(folder+'/reuse.json',JSON.stringify({source:existing,clip:digest(video)}))
  return registration
 }
 const receipt=await fetch(app+'/upload',{method:'POST',body:video,headers:{
  'Content-Type':'video/mp4','X-Policy':encodeURIComponent(JSON.stringify({name:'Sintel'}))
 }})
 assert.equal(receipt.status,201)
 return receipt.json()
}
const registration=await upload()
fs.writeFileSync(folder+'/upload.json',JSON.stringify(registration),{mode:0o600})
const project=registration.id
const {cues}=await (await fetch(app+'/projects/'+project)).json()
assert.deepEqual(cues.map(c=>[c.start,c.gap]),[[3.464,1.903],[9.834,1.742],[17.192,1.711],[35,2.111],[38.28,1.719]])
const record=row=>{
 fs.appendFileSync(folder+'/checks.jsonl',JSON.stringify(row)+'\n')
 console.log(row.index,row.id,row.step,row.error||row.action||row.status||row.seconds,row.wall)
}
const trials=cases.map(([id,text])=>[id,text])
trials.push(['C0','Sintel sits.'],['C1','The figure by the fire shifts forward and takes several slow steps away from the person near the entrance.'])
if(mode==='swap')trials.splice(0,trials.length,['C1','She crouches by the fire.'])
// Start with the multi-person shot in the repeat. Preserve the original
// case indices and score all cases whether or not earlier checks succeeded.
const order=Array.from(trials.keys())
if(existing&&!mode)order.unshift(...order.splice(4,1))
for(const index of order){
 const [id,text]=trials[index]
 const post=async(step,fields)=>{
  const start=performance.now()
  const meta={index,id,step}
  try{
   const response=await fetch(app+'/'+step,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({project,id,...fields}),signal:AbortSignal.timeout(600000)})
   assert.ok(response.ok,'HTTP '+response.status)
   const result=await response.json()
   assert.match(result.trace,/^[a-f0-9]{32}$/)
   record({...result,...meta,wall:Math.round(performance.now()-start)/1000})
   return result
  }catch(e){
   record({...meta,error:e.name,wall:Math.round(performance.now()-start)/1000})
   process.exitCode=1
  }
 }
 const render=await post('evaluate',{text,voice:'heart'})
 if(!render)continue
 assert.equal(render.text,text)
 if(Object.values(render.checks).every(Boolean))await post('review',{text})
 else{
  assert.equal(render.narrated,false)
  const prefix='.local/'+project+'/'
  assert.equal(digest(fs.readFileSync(prefix+render.trace+'.mp4')),digest(fs.readFileSync(prefix+id+'.mp4')))
 }
 await post('agent',{text,trace:render.trace})
}
