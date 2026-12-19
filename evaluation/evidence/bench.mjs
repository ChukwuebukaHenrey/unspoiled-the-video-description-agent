// The answer keys are only used by the separate scorer.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {flush} from '@sentry/node'
import {agentReview} from '../../pipeline.mjs'
import {cues} from '../../policy.mjs'
import {frames} from '../../visual.mjs'
import {decide as original} from '../agent/original.mjs'

const [modelName,file,protocol]=process.argv.slice(2)
if(!['original','evidence'].includes(protocol))throw Error('Invalid protocol')
const base=new URL('./holdout/',import.meta.url)
function sample({id,scene,line,seconds,gap}){
 if(!/^H[1-8]$/.test(id)||!/^[A-D]$/.test(scene))throw Error('Invalid fixture')
 const cue={id,project:'holdout',start:0,name:'',reveal:gap,gap}
 const images=()=>[0,1,2].map(n=>({type:'image_url',image_url:{
  url:'data:image/jpeg;base64,'+fs.readFileSync(new URL(scene+'-'+n+'.jpg',base),'base64')
 }}))
 return {id,cue,line,seconds,images}
}
const warmupAndOriginal=JSON.parse(fs.readFileSync(0,'utf8')).map(([scene,line,seconds],n)=>{
 const cue=cues.find(c=>c.id==='V'+scene)
 return {id:n?'C'+n:'warmup',cue,line,seconds,images:()=>frames(cue)}
})
const selected=protocol==='original'?warmupAndOriginal.slice(0,1):warmupAndOriginal
const inputs=selected.concat(JSON.parse(fs.readFileSync(new URL('inputs.json',base))).map(sample))
const runs=[]
for(const [index,{id,cue,line,seconds,images}] of inputs.entries()){
 const calls=[]
 const fingerprint=createHash('sha256').update(JSON.stringify([cue.id,cue.gap,cue.start,cue.reveal,line,seconds,images()])).digest('hex')
 const start=performance.now()
 const decision=await agentReview(cue,line,seconds,{
  port:18742,modelName,controller:protocol==='original'?original:undefined,images,hybrid:false,
  source:index?'benchmark':'warmup',onCall:c=>calls.push(c)
 })
 const row={case:index,id,modelName,protocol,fingerprint,...decision,seconds:Math.round(performance.now()-start)/1000,calls}
 runs.push(row)
 fs.writeFileSync(file+'.tmp',JSON.stringify(runs,null,2)+'\n')
 fs.renameSync(file+'.tmp',file)
 console.log(id,decision.steps.join(' > '),decision.action,row.seconds)
}
if(!await flush(15000))throw Error('Trace flush timed out')
