import {eligible,wide} from './context-review.mjs'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {observe,compare,repair,grounded,pose,frames,endpoints,model} from './visual.mjs'
import {check} from './policy.mjs'

// Keep upload-specific model outputs inside the deletable project folder.
// Keys include all model input bytes, prompt code and the model identifier.
const version=createHash('sha256').update(fs.readFileSync(new URL('./visual.mjs',import.meta.url))).digest('hex')
const pending=new Map()
export async function cached(c,stage,input,compute){
 const key=createHash('sha256').update(JSON.stringify([version,model,stage,input])).digest('hex')
 const path='.local/'+(c.project?c.project+'/':'')+'vision-'+key+'.json'
 if(fs.existsSync(path))return {...JSON.parse(fs.readFileSync(path)),cached:true}
 if(!pending.has(path)){
  pending.set(path,Promise.resolve().then(compute).then(value=>{
   fs.writeFileSync(path,JSON.stringify(value),{mode:0o600})
   return value
  }).finally(()=>pending.delete(path)))
 }
 return pending.get(path)
}
export function verdict(answer){
 const word=answer.trim().match(/^(YES|NO|UNKNOWN)\b/i)?.[1].toUpperCase()
 return word==='YES'?'supported':word==='NO'?'conflict':'uncertain'
}
export function hasChange(notes){
 const [first,last]=endpoints(notes).split('\n').map(x=>x.split(': ').slice(1).join(': ').toLowerCase())
 return first!==last
}
export function repeatsInference(notes,line){
 const normalize=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 const action=notes.match(/^ACTION:[ \t]*(.+)$/mi)?.[1]
 return !!action&&normalize(action)===normalize(line)
}
export async function review(c,line,stage=(_name,fn)=>fn()){
 const invoke=(name,input,fn)=>stage(name,()=>cached(c,name,input,fn))
 const observed=await invoke('observe',frames(c),()=>observe(c))
 if(observed.stop!=='stop')throw Error('Truncated observation')
 const notes=observed.text
 endpoints(notes)
 const judge=async proposal=>verdict((await invoke('compare',[notes,proposal],()=>compare(notes,proposal))).text)
 const status=await judge(line)
 const result={status,suggestion:null}
 if(status==='supported'){
  // If a richer claim depends on an inferred action despite identical
  // endpoint notes, require separate support from the positions alone.
  if(!hasChange(notes)&&!eligible(line)){
   const confirm=await invoke('ground',[endpoints(notes),line],()=>grounded(notes,line))
   if(verdict(confirm.text)!=='supported')return {status:'uncertain',suggestion:null}
  }
  return result
 }
 // A hand-focused observation can omit a correct description of the scene.
 // Keep identity, timing and rewrite checks separate from this second reading.
 if(eligible(line)){
  try{
   const broad=await invoke('wide',[wide.toString(),frames(c)],()=>wide(c))
   if(broad.stop==='stop'&&broad.text.trim()){
    const answer=await invoke('compare',[broad.text,line],()=>compare(broad.text,line))
    if(verdict(answer.text)==='supported')return {status:'supported',suggestion:null,contextMatch:true}
   }
  }catch{
   // No second opinion must never count as a positive.
   return {...result,contextUnavailable:true}
  }
 }
 if(!hasChange(notes))return result
 // Recheck candidates against endpoints stripped of the inferred action.
 // A more conservative pose is the only fallback, then defer to the editor.
 for(const [task,create] of [['repair',repair],['pose',pose]]){
  const candidate=await invoke(task,notes,()=>create(notes))
  const text=candidate.text
  if(candidate.stop!=='stop'||text===line||text.length>180||/[\x00-\x1f<>\[\]]/.test(text))continue
  const checks=check(c,text,0)
  if(!checks.identity||!checks.sentence)continue
  const evidence=await invoke('ground',[endpoints(notes),text],()=>grounded(notes,text))
  if(verdict(evidence.text)==='supported'&&await judge(text)==='supported'){
   // A rewrite that just repeats the witness's inference is not corroboration.
   if(!repeatsInference(notes,text))result.suggestion=text
   break
  }
 }
 return result
}
