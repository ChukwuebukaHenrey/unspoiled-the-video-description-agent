import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {clock,read,save} from '../../story-tools.mjs'
import {permitted} from '../../story-agent.mjs'
import {validateSpans,forwardSpans} from './telemetry.mjs'

const revisions={'4B':'1cd86afb9a95c410a6038ab3b40d8b578c892266','9B':'3885219b6810b007914f3a7950a8d1b469d598a5'}
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const verify=value=>{if(!value)throw Error('Invalid GPU analysis')}
const stages={survey:'survey',ledger:'contacts',planned:'proposals',contacts:'disputes',
 checked:'reviewed-drafts',suggestions:'suggestions'}
const safeLabel=s=>typeof s==='string'&&/^[a-z_][a-z0-9_]{0,63}$/.test(s)

export function validateEvents(source,survey,suggestions){
 const {frames,shots}=survey
 verify(Number.isInteger(frames)&&Math.abs(frames-24*source.duration)<2)
 verify(Array.isArray(shots)&&shots.length>0&&shots.length<=frames&&shots.at(-1).end===frames)
 verify(Array.isArray(suggestions.events)&&suggestions.events.length===shots.length)
 for(const [i,shot] of shots.entries()){
  verify(shot.index===i&&shot.start===(i?shots[i-1].end:0)&&Number.isInteger(shot.end)&&shot.end>shot.start)
  const event=suggestions.events[i]
  for(const beat of event.lead?[event,event.lead]:[event]){
   verify(!Object.hasOwn(beat,'approved')&&beat.index===i&&beat.begin===clock(shot.start)&&
    beat.end===(beat===event?clock(shot.end):event.seen)&&Number.isFinite(beat.seen)&&
    beat.seen>=beat.begin&&beat.seen<beat.end&&['PROPOSE','QUIET','HOLD'].includes(beat.decision))
   verify(!beat.steps||(Array.isArray(beat.steps)&&beat.steps.length<=64&&beat.steps.every(safeLabel)))
   if(beat.decision==='PROPOSE'){
    verify(beat.seen<source.duration&&['main','detail'].includes(beat.priority)&&permitted(source,beat.line,beat.seen))
   }else verify(!beat.line&&!beat.lead&&beat===event)
  }
 }
}

// Accept a complete batch atomically at the validation boundary. A report
// never chooses a disk path, an approved line, a cue time or the original film.
export function checkBatch(report,dirs){
 const {accelerator:gpu,jobs,protocol}=report
 verify(protocol==='unspoiled-story-1'&&Array.isArray(jobs)&&jobs.length&&jobs.length===dirs.length)
 verify(typeof gpu.gpu==='string'&&gpu.gpu.length>2&&gpu.runtime==='llama.cpp b13435, CUDA 12.8')
 for(const [key,revision] of Object.entries(revisions)){
  const m=gpu.models[key]
  verify(m.revision===revision&&Number.isInteger(m.load_delta_MiB)&&m.load_delta_MiB>=1024&&
   m.loaded_gpu_MiB-m.initial_gpu_MiB===m.load_delta_MiB&&m.peak_device_MiB>=m.loaded_gpu_MiB&&m.gpu_samples>=2)
 }
 const ids=new Set()
 return jobs.map((job,index)=>{
  const dir=dirs[index]
  verify(job.index===index&&job.digest===sha(dir+'/film.mp4')&&job.policy===sha(dir+'/source.json'))
  verify(Number.isFinite(job.seconds)&&job.seconds>0&&job.seconds<=3600)
  const spans=validateSpans(job.spans,job.traces,job.run)
  verify(spans.some(s=>s.attributes['story.role']?.value==='primary'&&s.status==='ok'))
  for(const [n,stage] of Object.keys(stages).entries()){
   const id=job.traces[n]
   verify(!ids.has(id)&&job[stage].trace===id)
   ids.add(id)
  }
  verify(job.ledger.survey===job.survey.trace&&job.planned.survey===job.survey.trace&&
   job.contacts.ledger===job.ledger.trace&&job.checked.director===job.planned.trace&&job.suggestions.review===job.checked.trace)
  validateEvents(read(dir+'/source.json'),job.survey,job.suggestions)
  return {dir,job,spans}
 })
}

export async function acceptResult({dir,job,spans},{stop=()=>false,traces=[]}={}){
 if(stop())return
 for(const [key,file] of Object.entries(stages))save(dir+'/'+file+'.json',job[key])
 traces.push(...job.traces)
 // The media is usable even if the telemetry service has an outage.
 try{
  await forwardSpans(spans)
  return true
 }catch{return false}
}
