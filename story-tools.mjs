import fs from 'node:fs'
import {AsyncLocalStorage} from 'node:async_hooks'
import {createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import * as S from '@sentry/node'
import {model} from './visual.mjs'
import {complete,parseObservation} from './agent.mjs'
import {runInference} from './inference-queue.mjs'

const exec=promisify(execFile)
// Correlate the separate, potentially long observation, decision and audio
// traces using a random run tag unrelated to the video's access key.
const context=new AsyncLocalStorage()
export function withRun(run,fn){
 if(!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(run))throw Error('Invalid run tag')
 return context.run(run,fn)
}
export const clock=frame=>Math.round(frame/24*1000)/1000
export function parseScene(text){
 if(typeof text!=='string'||text.length>1500)return null
 const parts=text.trim().split(/\r?\n/).map(line=>line.replaceAll('**','').trim()).filter(Boolean)
 if(parts.length!==3)return null
 const fields=['FIRST:','LAST:','ACTION:'].map(prefix=>parts.find(p=>p.toUpperCase().startsWith(prefix)))
 return fields.every(Boolean)?parseObservation(fields.join('\n')):null
}
export const read=file=>JSON.parse(fs.readFileSync(file))
export const save=(file,data)=>{
 fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600})
 fs.renameSync(file+'.tmp',file)
}
export const tool=(name,fn,fields={})=>S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool '+name,
 attributes:{'gen_ai.tool.name':name,...fields}},fn)
export const trace=(name,fn)=>S.startNewTrace(()=>S.startSpan({op:'gen_ai.invoke_agent',name:'invoke_agent '+name,
 attributes:{'gen_ai.agent.name':name,'gen_ai.operation.name':'invoke_agent','story.version':3,
  ...(context.getStore()?{'story.run':context.getStore()}:{})}},fn))
export const python=async(...args)=>(await exec('python',['-B',...args],
 {env:{PATH:process.env.PATH,PYTHONPATH:'.deps',OPENBLAS_NUM_THREADS:'1'},timeout:60000})).stdout
const models={primary:[model,18821],review:['Qwen3.5-9B-Q4_K_M',18742]}
export function engine(dir,stop=()=>false){
 return async(request,role='primary')=>{
  const [name,port]=models[role]
  // Only cache immutable evidence, never the verdict, edit or playback policy.
  const hash=request.images&&createHash('sha256').update(JSON.stringify([name,request,complete.toString()])).digest('hex')
  const path=dir+'/observation-'+hash+'.json'
  const check=()=>{if(stop())throw Error('Stopped')}
  check()
  if(hash&&fs.existsSync(path))return S.startSpan({name:'Reuse '+request.stage,op:'cache.get',
   attributes:{'cache.hit':true,'story.stage':request.stage}},()=>read(path).value)
  return runInference(async()=>{
   check()
   return S.startSpan({name:'chat '+name,op:'gen_ai.chat',attributes:{'gen_ai.provider.name':'llama.cpp',
    'gen_ai.operation.name':'chat','gen_ai.request.model':name,'story.stage':request.stage,'story.role':role}},async span=>{
    const out=await complete(request,name,port)
    span.setAttributes({'gen_ai.usage.input_tokens':out.usage.prompt_tokens,'gen_ai.usage.output_tokens':out.usage.completion_tokens,
     'story.complete':!!out.value})
    check()
    if(hash&&out.value)save(path,{value:out.value})
    return out.value
   })
  },stop.signal)
 }
}
export function ordered(dir,frames,view='frame'){
 if(!['frame','detail'].includes(view))throw Error('Invalid view')
 return frames.flatMap((f,i)=>[{type:'text',text:i===0?'Start':i===frames.length-1?'End':'Middle '+i},
  {type:'image_url',image_url:{url:'data:image/jpeg;base64,'+fs.readFileSync(dir+'/'+view+'-'+f+'.jpg','base64')}}])
}
const observe='Three consecutive movie images in time order. Track every visible person. Compare their posture, movement and any objects they handle. Include who reaches, gives or receives an object if visible. Report only what is seen. No names, motives, offscreen events or guesses. Use exactly three short lines.\nFIRST: position and contact at the start\nLAST: position and contact at the end\nACTION: main physical change or no change.'
export async function survey(dir,{progress=()=>{},stop=()=>false}={}){
 const ask=engine(dir,stop)
 return trace('Scene observer',async root=>{
  const {frames,shots}=await tool('scan_motion',async()=>JSON.parse(await python('scan_story.py',dir)))
  const result={trace:root.spanContext().traceId,frames,shots}
  const {speech}=read(dir+'/source.json')
  for(const shot of shots){
   if(stop())throw Error('Stopped')
   shot.dialogue=speech.some(([a,b])=>a<shot.end/24&&b>shot.start/24)
   const attrs={'story.shot':shot.index,'story.during_speech':shot.dialogue,'story.motion':shot.change}
   progress('observe',shot.index,shots.length)
   if(shot.end-shot.start<10)shot.issue='brief'
   else try{
    await tool('inspect_change',async span=>{
     const frames=[shot.frames[0],shot.frames[Math.floor(shot.frames.length/2)],shot.frames.at(-1)]
     const text=await ask({stage:'change',prompt:observe,images:ordered(dir,frames)})
     const observation=parseScene(text)
     if(observation&&!parseObservation(text))span.setAttribute('story.reordered',true)
     if(observation)shot.observation=observation
     else shot.issue='incomplete'
     span.setAttribute('story.observed',!!observation)
    },attrs)
   }catch{if(stop())throw Error('Stopped');shot.issue='unavailable'}
   save(dir+'/survey.json',result)
  }
  const observed=shots.filter(s=>s.observation).length
  root.setAttributes({'story.frames':frames,'story.shots':shots.length,'story.observed':observed,
   'story.observed_speech':shots.filter(s=>s.observation&&s.dialogue).length})
  if(!observed)throw Error('No observations')
  return result
 })
}
