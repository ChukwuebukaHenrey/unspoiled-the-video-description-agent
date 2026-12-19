import fs from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {importProject} from './pipeline.mjs'
import {Invalid,maxBytes} from './uploads.mjs'
import {read,save,survey,withRun} from './story-tools.mjs'
import {inspectObjects,inspectDisputes} from './story-contact.mjs'
import {direct} from './story.mjs'
import {permitted} from './story-agent.mjs'
import {finalizeStory} from './story-final.mjs'
import {reviewStory} from './story-review.mjs'
import {makeTrack} from './story-render.mjs'
import {modes} from './story-timing.mjs'

let uploading=false
const active=new Map()
const busy=()=>uploading||active.size>0
const state=dir=>dir+'/story.json'
const exists=dir=>fs.existsSync(state(dir))
const remove=dir=>fs.rmSync(dir,{recursive:true,force:true})
const isStopped=dir=>!!active.get(dir)?.removed

export function reviewed(source,events,rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>24)throw new Invalid('Choose between 1 and 24 lines.')
 const approved=[]
 for(const row of rows){
  const {index,seen,priority,line,approved:ok}=row||{}
  const shot=events.find(e=>e.index===index)
  if(!shot||ok!==true||!Number.isFinite(seen)||seen<shot.begin||seen>=shot.end||seen>=source.duration||
     !['main','detail'].includes(priority)||!permitted(source,line,seen))throw new Invalid('Check each description, its first visible time and any protected name. End each line with punctuation.')
  if(approved.some(c=>Math.abs(c.seen-seen)<.04||c.line===line.trim()&&Math.abs(c.seen-seen)<5))
   throw new Invalid('Check the repeated time or line.')
  // An editor may recover missed actions after watching the shot. Only use
  // explicitly submitted text. Never substitute a model draft on a blank row.
  const match=[shot.lead,shot].find(e=>e&&e.line===line.trim()&&e.seen===seen)
  const bounded=match&&(match.bounded||match.contact?.state==='USE'||match.reason==='posture_only')
  approved.push({index,seen,line:line.trim(),priority,approved:true,...(bounded?{end:match.end,bounded:true,
   ...(match.phase?{phase:match.phase}:{}),...(match.contact?{contact:match.contact}:{})}:{})})
 }
 return approved
}

function launch(dir,stage,run){
 const status=read(state(dir))
 const progress=(stage,current,total)=>{
  Object.assign(status,{stage,current,total})
  if(!isStopped(dir))save(state(dir),status)
 }
 active.set(dir,{removed:false})
 delete status.error
 progress(stage,0,0)
 const stop=()=>isStopped(dir)
 Promise.resolve().then(()=>run(progress,stop,status)).then(()=>{
  progress('ready')
 }).catch(()=>{
  status.error=stage==='render'?'The voice or video could not be rendered. Try shorter lines.':'Scene analysis did not finish. Check local models and try again.'
  progress(stage==='render'?'ready':'failed')
 }).finally(()=>{
  if(stop())remove(dir)
  active.delete(dir)
 })
}

async function start(req,res,send){
 if(req.headers['content-type']!=='video/mp4')return send(res,415,{error:'Choose an MP4 with audio.'})
 if(Number(req.headers['content-length'])>maxBytes)return send(res,413,{error:'Choose a file under 40 MiB.'})
 if(busy())return send(res,429,{error:'Another clip is processing. Try again shortly.'})
 uploading=true
 try{
  const {id,trace}=await importProject(req,true)
  const dir='.local/'+id
  if(res.destroyed){remove(dir);return}
  save(state(dir),{stage:'scan',traces:[trace]})
  launch(dir,'scan',(progress,stop,status)=>withRun(randomUUID(),async()=>{
   const observation=await survey(dir,{progress,stop})
   status.traces.push(observation.trace)
   const ledger=await inspectObjects(dir,observation,{progress,stop})
   status.traces.push(ledger.trace)
   const planned=await direct(dir,observation,{progress,stop})
   status.traces.push(planned.trace)
   const contacts=await inspectDisputes(dir,observation,ledger,{progress,stop})
   status.traces.push(contacts.trace)
   const checked=await reviewStory(dir,observation,planned,{progress,stop,contacts})
   status.traces.push(checked.trace)
   if(stop())return
   const final=await finalizeStory(dir,observation,planned,checked)
   status.traces.push(final.trace)
  }))
  return send(res,202,{id})
 }catch(e){
  return send(res,422,{error:e instanceof Invalid?e.message:'Cannot read this clip. Check the format and audio.'})
 }finally{uploading=false}
}
async function render(req,res,dir,send){
 if(req.headers['content-type']!=='application/json')return send(res,415,{})
 let raw=''
 req.setEncoding('utf8')
 for await(const chunk of req){raw+=chunk;if(raw.length>32000)return send(res,413,{})}
 if(busy()||!exists(dir)||read(state(dir)).stage!=='ready')return send(res,409,{error:'Wait until the current job finishes.'})
 try{
  const {mode,voice,rows}=JSON.parse(raw)
  if(!modes.includes(mode)||!['heart','michael'].includes(voice))throw new Invalid('Check the mode and voice.')
  const events=reviewed(read(dir+'/source.json'),read(dir+'/suggestions.json').events,rows)
  launch(dir,'render',async(_progress,stop,status)=>{
   const key=randomBytes(16).toString('hex')
   const plan=await makeTrack(dir,events,{mode,voice,out:dir+'/'+key,stop})
   if(stop())return
   const last=status.output?.key
   status.traces.push(plan.trace)
   status.output={key:plan.cues.length?key:null,mode,voice,count:plan.cues.length,
    skipped:plan.skipped,extra:plan.extra,duration:plan.duration}
   if(last)for(const ext of ['mp4','m4a','vtt'])fs.rmSync(dir+'/'+last+'.'+ext,{force:true})
  })
  return send(res,202,{})
 }catch(e){return send(res,400,{error:e instanceof Invalid?e.message:'Invalid request.'})}
}

export async function handleStory(req,res,send){
 if(req.url==='/stories'&&req.method==='POST')return start(req,res,send)
 const match=/^\/stories\/([0-9a-f]{32})(?:\/(render))?$/.exec(req.url)
 if(!match)return send(res,404,{})
 const dir='.local/'+match[1]
 if(!exists(dir)||isStopped(dir))return send(res,404,{})
 if(match[2]&&req.method==='POST')return render(req,res,dir,send)
 if(!match[2]&&req.method==='DELETE'){
  const job=active.get(dir)
  if(job)job.removed=true
  else remove(dir)
  return send(res,job?202:200,{})
 }
 if(!match[2]&&req.method==='GET'){
  const status=read(state(dir))
  if(!active.has(dir)&&!['failed','ready'].includes(status.stage))
   return send(res,200,{stage:'failed',error:'Analysis was interrupted. Delete and retry this clip.'})
  if(status.stage==='ready')status.events=read(dir+'/suggestions.json').events.map(
   ({index,begin,end,seen,line,priority,steps,decision,reason,lead})=>({index,begin,end,seen,line,priority,steps,decision,reason,
    ...(lead?{lead:{index,begin,end:lead.end,seen:lead.seen,line:lead.line,priority:lead.priority}}:{})}))
  return send(res,200,status)
 }
 return send(res,405,{})
}
export function storyFile(path){
 const match=/^\/stories\/([0-9a-f]{32})\/(film\.mp4|([0-9a-f]{32})\.(?:mp4|m4a|vtt))$/.exec(path)
 if(!match)return
 const dir='.local/'+match[1]
 if(!exists(dir)||isStopped(dir))return
 if(match[3]&&read(state(dir)).output?.key!==match[3])return
 return dir+'/'+match[2]
}
