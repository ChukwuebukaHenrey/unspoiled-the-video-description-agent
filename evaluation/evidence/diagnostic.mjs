// Follow-up on the 4B observer. Test a single change to motion prompts.
// This isolated accuracy probe has no Sentry transport. Reuse exact local
// requests within this process only, never as independent latency samples.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {decide,complete} from '../../agent.mjs'
import {frames,model} from '../../visual.mjs'
import {cues} from '../../policy.mjs'

const [output]=process.argv.slice(2)
if(!output||fs.existsSync(output))throw Error('Supply a fresh output path')
const original=JSON.parse(fs.readFileSync(0,'utf8')).map(([scene,line,seconds],i)=>{
 const cue=cues.find(c=>c.id==='V'+scene)
 return {id:'C'+(i+1),line,cue,seconds,images:()=>frames(cue)}
})
function load(folder){
 const dir=new URL('./'+folder+'/',import.meta.url)
 return JSON.parse(fs.readFileSync(new URL('inputs.json',dir))).map(({id,scene,line,seconds,gap})=>{
  if(!/^[A-G]$/.test(scene))throw Error('Unexpected scene')
  return {id,line,seconds,cue:{id,gap,name:'',project:'holdout',start:0,reveal:gap},images:()=>
   [0,1,2].map(n=>({type:'image_url',image_url:{
    url:'data:image/jpeg;base64,'+fs.readFileSync(new URL(scene+'-'+n+'.jpg',dir),'base64')
   }}))}
 })
}
const wide='Three consecutive film frames. Follow the main person across the whole shot. Track posture, nearby landmarks, and objects they touch. Compare the starting and ending positions. No names or guesses. Use one short literal sentence per field.\nFIRST: setting and starting position\nLAST: final position and contact\nACTION: visible change with direction, or no change.'
const labels=['First frame','Middle frame','Last frame']
const cache=new Map(),rows=[]
const reserve=load('reserve')
for(const [variant,batch] of [['wide',original.concat(load('holdout'),reserve)],['motion',reserve]]){
 for(const input of batch){
  const calls=[]
  const decision=await decide({...input,chat:async req=>{
   if(variant==='wide'&&req.stage==='motion'){
    req={...req,prompt:wide,images:req.images.flatMap((img,n)=>[{type:'text',text:labels[n]},img])}
   }
   const key=createHash('sha256').update(JSON.stringify(req)).digest('hex')
   const reused=cache.has(key)
   if(!reused)cache.set(key,await complete(req,model,18821))
   const {value,usage}=cache.get(key)
   calls.push({stage:req.stage,key,reused,output:value,usage})
   return value
  }})
  rows.push({id:input.id,variant,...decision,calls})
  fs.writeFileSync(output,JSON.stringify(rows,null,2)+'\n')
  console.log(variant,input.id,decision.action,decision.reason)
 }
}
