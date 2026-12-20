import fs from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {importProject} from './pipeline.mjs'
import {Invalid,maxBytes,token} from './uploads.mjs'
import {read,save,withRun} from './story-tools.mjs'
import {analyzeStory} from './story-analysis.mjs'
import {analyzeOnKaggle,enabled as gpuEnabled,maxFilm,maxZip,GPUError,examples,openExample,
 exampleCredit,receiveArchive,finishJob} from './story-gpu.mjs'
import {permitted} from './story-agent.mjs'
import {makeTrack} from './story-render.mjs'
import {modes} from './story-timing.mjs'

let uploading=false
const active=new Map()
const busy=()=>uploading||[...active.values()].some(job=>!job.removed)
const state=dir=>dir+'/story.json'
const exists=dir=>fs.existsSync(state(dir))
const remove=dir=>fs.rmSync(dir,{recursive:true,force:true})
const isStopped=dir=>!!active.get(dir)?.removed
const contentType=req=>req.headers['content-type']?.split(';',1)[0].trim().toLowerCase()
function removeMix(dir,key){
 if(typeof key!=='string'||!token.test(key))return
 for(const ext of ['mp4','m4a','vtt'])fs.rmSync(dir+'/'+key+'.'+ext,{force:true})
}

export function reviewed(source,events,rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>24)throw new Invalid('Choose between 1 and 24 lines.')
 const approved=[],pairs=new Map()
 for(const row of rows){
  const {index,seen,priority,line,phase,approved:ok}=row||{}
  const shot=events.find(e=>e.index===index)
  if(!shot||ok!==true||!Number.isFinite(seen)||seen<shot.begin||seen>=shot.end||seen>=source.duration||
     phase!==undefined&&(!shot.lead||!['lead','handoff'].includes(phase))||
     !['main','detail'].includes(priority)||!permitted(source,line,seen))
   throw new Invalid('Check each description, its first visible time and any protected name. End each line with punctuation.')
  if(approved.some(c=>Math.abs(c.seen-seen)<.04||c.line===line.trim()&&Math.abs(c.seen-seen)<5))
   throw new Invalid('Check the repeated time or line.')
  // An editor may recover missed actions after watching the shot. Only use
  // explicitly submitted text. Never substitute a model draft on a blank row.
  // Derive timing limits from the shot even if the editor corrected its
  // wording or time. Older clients did not send a phase on lead-ins.
  let role=phase
  if(!role&&shot.lead){
   if(shot.lead.line===line.trim())role='lead'
   else if(shot.line===line.trim())role='handoff'
   else if(shot.lead.seen===seen)role='lead'
   else if(shot.seen===seen)role='handoff'
  }
  const lead=role==='lead'
  if(lead&&seen>=shot.lead.end)throw new Invalid('Keep the approach before the handoff.')
  const beat=lead?shot.lead:shot
  const bounded=lead||beat.bounded||beat.contact?.state==='USE'||beat.reason==='posture_only'
  const entry={index,seen,line:line.trim(),priority,approved:true,
   ...(beat.fact?.verified&&beat.line===line.trim()&&beat.seen===seen?{fact:beat.fact}:{}),
   ...(bounded?{end:beat.end,bounded:true}:{}),...(lead?{phase:'lead'}:{})}
  if(role){
   const pair=pairs.get(index)||{}
   if(pair[role])throw new Invalid('Check each approach or handoff only once.')
   pair[role]=entry
   pairs.set(index,pair)
  }
  approved.push(entry)
 }
 for(const {lead,handoff} of pairs.values()){
  if(!lead||!handoff)continue
  if(lead.seen>=handoff.seen)throw new Invalid('Keep the approach before the handoff.')
  lead.end=Math.min(lead.end,handoff.seen)
 }
 return approved
}

function launch(dir,stage,run){
 const status=read(state(dir))
 const progress=(stage,current,total)=>{
  Object.assign(status,{stage,current,total})
  if(!isStopped(dir))save(state(dir),status)
 }
 delete status.error
 progress(stage,0,0)
 const controller=new AbortController()
 active.set(dir,{removed:false,controller})
 const stop=()=>isStopped(dir)
 stop.signal=controller.signal
 Promise.resolve().then(()=>run(progress,stop,status)).then(()=>{
  if(status.stage!=='gpu_result')progress('ready')
 }).catch(error=>{
  status.error=stage==='render'?'The voice or video could not be rendered. Try shorter lines.':
   error instanceof GPUError?error.message:status.compute==='kaggle'?'The GPU result could not be verified. Check the private job.':
   'Scene analysis did not finish. Check local models and try again.'
  // If storage itself failed, GET will report the interrupted job once
  // this worker exits. Do not turn a failed progress write into a crash.
  try{progress(stage==='render'?'ready':'failed')}catch{}
 }).finally(()=>{
  active.delete(dir)
 })
}

async function start(req,res,send){
 const compute=req.headers['x-compute']??'cpu'
 if(!['cpu','kaggle'].includes(compute))return send(res,400,{error:'Choose a valid compute option.'})
 if(compute==='kaggle'&&!gpuEnabled())return send(res,503,{error:'Private GPU processing is unavailable.'})
 if(contentType(req)!=='video/mp4')return send(res,415,{error:'Choose an MP4 with audio.'})
 if(Number(req.headers['content-length'])>maxBytes)return send(res,413,{error:'Choose a file under 40 MiB.'})
 if(busy())return send(res,429,{error:'Another clip is processing. Try again shortly.'})
 uploading=true
 let dir
 try{
  const {id,trace}=await importProject(req,true)
  dir='.local/'+id
  if(res.destroyed){remove(dir);return}
  if(compute==='kaggle'&&fs.statSync(dir+'/film.mp4').size>maxFilm)
   throw new Invalid('The normalized clip exceeds the 11 MiB GPU limit. Shorten it or use the workspace CPU.')
  save(state(dir),{stage:'scan',compute,traces:[trace]})
  launch(dir,'scan',(progress,stop,status)=>compute==='kaggle'?analyzeOnKaggle(dir,progress,stop,status):
   withRun(randomUUID(),()=>analyzeStory(dir,{progress,stop,traces:status.traces})))
  return send(res,202,{id})
 }catch(e){
  if(dir&&!active.has(dir))remove(dir)
  return send(res,422,{error:e instanceof Invalid?e.message:'Cannot read this clip. Check the format and audio.'})
 }finally{uploading=false}
}
async function render(req,res,dir,send){
 if(contentType(req)!=='application/json')return send(res,415,{error:'Send the checked lines as JSON.'})
 const tooLarge=()=>send(res,413,{error:'The submitted descriptions are too long.'})
 if(Number(req.headers['content-length'])>32000)return tooLarge()
 let raw='',size=0
 req.setEncoding('utf8')
 for await(const chunk of req){
  size+=Buffer.byteLength(chunk)
  if(size>32000)return tooLarge()
  raw+=chunk
 }
 if(busy()||!exists(dir)||read(state(dir)).stage!=='ready')return send(res,409,{error:'Wait until the current job finishes.'})
 try{
  const {mode,voice,rows}=JSON.parse(raw)
  if(!modes.includes(mode)||!['heart','michael'].includes(voice))throw new Invalid('Check the mode and voice.')
  const events=reviewed(read(dir+'/source.json'),read(dir+'/suggestions.json').events,rows)
  launch(dir,'render',async(_progress,stop,status)=>{
   const key=randomBytes(16).toString('hex')
   try{
    const plan=await makeTrack(dir,events,{mode,voice,out:dir+'/'+key,stop,credit:exampleCredit(status.example)})
    if(stop())return
    const last=status.output?.key
    status.traces.push(plan.trace)
    status.output={key:plan.cues.length?key:null,mode,voice,count:plan.cues.length,
     skipped:plan.skipped,extra:plan.extra,duration:plan.duration}
    removeMix(dir,last)
   }catch(error){
    removeMix(dir,key)
    throw error
   }
  })
  return send(res,202,{})
 }catch(e){return send(res,400,{error:e instanceof Invalid?e.message:'Invalid request.'})}
}

async function result(req,res,dir,send){
 if(contentType(req)!=='application/zip')return send(res,415,{error:'Choose the private result ZIP.'})
 if(Number(req.headers['content-length'])>maxZip)return send(res,413,{error:'The result is too large.'})
 if(busy()||read(state(dir)).stage!=='gpu_result')return send(res,409,{error:'No report is pending for this clip.'})
 uploading=true
 try{
  const chunks=[]
  let size=0
  for await(const chunk of req){
   size+=chunk.length
   if(size>maxZip)return send(res,413,{error:'The result is too large.'})
   chunks.push(chunk)
  }
  if(!exists(dir))return send(res,404,{})
  await receiveArchive(dir,Buffer.concat(chunks))
  if(!exists(dir))return send(res,404,{})
  launch(dir,'gpu_verify',(progress,stop,status)=>finishJob(dir,progress,stop,status))
  return send(res,202,{})
 }catch{return send(res,422,{error:'This ZIP does not match the private result for this clip.'})}
 finally{uploading=false}
}
export async function handleStory(req,res,send){
 if(req.url==='/stories/compute'&&req.method==='GET')return send(res,200,{kaggle:gpuEnabled(),samples:examples()})
 const sample=/^\/stories\/example\/([a-z]+)$/.exec(req.url)
 if(sample&&req.method==='POST'){
  if(contentType(req)!=='application/json')return send(res,415,{})
  if(Number(req.headers['content-length'])>32||req.headers['transfer-encoding'])return send(res,413,{})
  const value=openExample(sample[1])
  return send(res,value?201:404,value||{})
 }
 if(req.url==='/stories'&&req.method==='POST')return start(req,res,send)
 const match=/^\/stories\/([0-9a-f]{32})(?:\/(render|result))?$/.exec(req.url)
 if(!match)return send(res,404,{})
 const dir='.local/'+match[1]
 if(!exists(dir)||isStopped(dir))return send(res,404,{})
 if(match[2]&&req.method==='POST')return (match[2]==='render'?render:result)(req,res,dir,send)
 if(!match[2]&&req.method==='DELETE'){
  const job=active.get(dir)
  // Revoke the capability on disk before acknowledging deletion. A job
  // blocked on a model may outlive this request or the entire process.
  remove(dir)
  if(job){
   job.removed=true
   job.controller.abort()
  }
  return send(res,job?202:200,{})
 }
 if(!match[2]&&req.method==='GET'){
  let status
  try{
   status=read(state(dir))
   if(!active.has(dir)&&!['failed','ready','gpu_result'].includes(status.stage))
    status={stage:'failed',compute:status.compute,error:status.compute==='kaggle'?
     'Analysis was interrupted. Check the private job before retrying.':'Analysis was interrupted. Delete and retry this clip.'}
   if(status.stage==='ready')status.events=read(dir+'/suggestions.json').events.map(
    ({index,begin,end,seen,line,priority,steps,decision,reason,lead})=>({index,begin,end,seen,line,priority,steps,decision,reason,
     ...(lead?{lead:{index,begin,end:lead.end,seen:lead.seen,line:lead.line,priority:lead.priority}}:{})}))
  }catch{
   // Keep Delete available even when a saved manifest is unreadable.
   status={stage:'failed',error:'Could not read this review. Delete and retry this clip.'}
  }
  return send(res,200,status)
 }
 return send(res,405,{})
}
export function storyFile(path){
 const match=/^\/stories\/([0-9a-f]{32})\/(film\.mp4|([0-9a-f]{32})\.(?:mp4|m4a|vtt))$/.exec(path)
 if(!match)return
 const dir='.local/'+match[1]
 if(!exists(dir)||isStopped(dir))return
 if(match[3]){
  try{if(read(state(dir)).output?.key!==match[3])return}
  catch{return}
 }
 return dir+'/'+match[2]
}
