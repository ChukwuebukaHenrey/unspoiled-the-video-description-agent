// Aggregate on the operator's machine. Never include speech, frame data,
// filenames, session capabilities, or movie events in the exported summary.
import {readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {possibleSlots} from '../../progressive-media.mjs'
import {projectPlayback} from './kaggle-media.mjs'
import {gpuFolders,gpuSegments,verifyProvider} from './telemetry.mjs'
import {auditFeature} from './feature-audit.mjs'
import {auditReport} from './continuity.mjs'
const round=n=>Math.round(n*1000)/1000
const stats=values=>{
 const a=values.toSorted((x,y)=>x-y)
 if(!a.length)return null
 assert.ok(a.every(x=>Number.isFinite(x)&&x>=0))
 return {total:round(a.reduce((x,y)=>x+y)),p50:round(a[Math.ceil(a.length*.5)-1]),p95:round(a[Math.ceil(a.length*.95)-1]),
  max:round(a.at(-1)),overEight:a.filter(x=>x>8).length}
}

export function measureMedia({windows,trace},duration){
 assert.equal(windows.length,Math.ceil(duration/8))
 for(const [i,w] of windows.entries()){
  assert.equal(w.index,i)
  assert.equal(w.start,8*i)
  assert.equal(w.end,Math.min(w.start+8,duration))
  assert.deepEqual(w.timestamps,[w.start,w.start+2,w.start+4].filter(t=>t<w.end))
  for(const gap of w.gaps){
   assert.ok(gap.start>=w.start&&gap.end<=w.end&&gap.end>gap.start)
   assert.equal(w.speech.some(s=>gap.start<s.end&&gap.end>s.start),false)
  }
 }
 const slots=windows.map(w=>Math.max(0,...w.gaps.map(g=>g.end-Math.max(g.start,w.timestamps.at(-1)))))
 const noGap=windows.filter(w=>!possibleSlots(w.gaps,w.timestamps.at(-1)).length).length
 assert.equal(noGap,slots.filter(n=>n<.25).length)
 return {trace,duration,sections:windows.length,frames:windows.reduce((n,w)=>n+w.timestamps.length,0),
  samplingSeconds:stats(windows.map(w=>w.seconds)),noGap,eligible:slots.length-noGap,
  atLeastOneSecond:slots.filter(n=>n>=1).length,atLeast1_5Seconds:slots.filter(n=>n>=1.5).length}
}
function playbackSummary({windows,...rest}){
 return {...rest,startup:round(rest.startup),worstDelay:round(Math.max(...windows.map(w=>w.lateBy)))}
}
export function summarize(jobName,provider='kaggle'){
 assert.ok(['full','feature'].includes(jobName))
 const {media:source,output}=gpuFolders(jobName,provider)
 const load=path=>JSON.parse(readFileSync(path,'utf8'))
 const feature=jobName==='feature'
 const media=load(source+'/measured.json')
 const local=measureMedia(media,feature?5291.84:888)
 if(!existsSync(output+'/unspoiled-results.json'))return {local,gpu:'Report not received'}
 const report=load(output+'/unspoiled-results.json')
 verifyProvider(report,provider)
 const timing=existsSync(output+'/spoken/timing.json')?load(output+'/spoken/timing.json'):null
 if(timing&&(provider!=='kaggle'||timing.provider!==undefined||timing.run!==undefined)){
  assert.ok(timing.provider===provider&&typeof timing.run==='string'&&timing.run.length>0&&timing.run===report.jobs[0].run)
 }
 const audit=feature?auditFeature(report,timing?{timing,media}:undefined):auditReport(report)
 assert.equal(audit.errors.length,0)
 const job=report.jobs[0]
 const {windows,spans,traces}=job
 const groups=gpuSegments(job,provider)
 const model=role=>{
  const calls=spans.filter(s=>s.op==='gen_ai.chat'&&s.attributes['story.role']===role)
  const seconds=calls.map(c=>c.end_timestamp-c.start_timestamp)
  const tokens=type=>calls.reduce((n,c)=>n+(c.attributes['gen_ai.usage.'+type+'_tokens']??0),0)
  return {calls:calls.length,failed:calls.filter(c=>c.attributes['progressive.failed']).length,
   first:seconds.length?round(seconds[0]):null,warm:stats(seconds.slice(1)),input:tokens('input'),output:tokens('output')}
 }
 const gpu={provider,warmStart:provider==='modal'&&report.accelerator.warm_start===true,setup:round(report.accelerator.setup_seconds),analysis:round(job.seconds),
  sections:windows.length,measured:stats(windows.map(w=>w.seconds)),proposals:windows.filter(w=>w.events.length).length,
  failed:windows.filter(w=>w.reason==='unavailable').length,lateWithFixedStartup:windows.filter(w=>w.lateBy>0).length,
  primary:model('primary'),review:model('review'),traceSizes:groups.map(s=>s.length),traces}
 const {specific,opportunities,vague,unverified,priorAcrossCuts}=audit
 const quality={audited:audit.audited??audit.windows,specific,opportunities,vague,unverified,priorAcrossCuts}
 if(!timing)return {local,gpu,quality,delivery:'Voice measurements pending'}
 assert.equal(timing.mediaTrace,media.trace)
 assert.equal(timing.windows.length,windows.length)
 const fitted=timing.windows.filter(w=>w.sound)
 for(const w of fitted){
  assert.equal(w.sound.text,windows[w.index].events[0].text)
  assert.ok(w.line>=media.windows[w.index].timestamps.at(-1))
  assert.ok(media.windows[w.index].gaps.some(g=>w.line>=g.start&&w.sound.end<=g.end))
 }
 const fixed=projectPlayback(timing.windows,16),measured=projectPlayback(timing.windows)
 assert.deepEqual(measured,timing.measured)
 assert.deepEqual(fixed,timing.fixed)
 // Counterfactual only. Drop compute costs for sections that the player
 // now omits for dialogue. Keep all other actual decisions and durations.
 const pruned=timing.windows.map((w,i)=>{
  const m=media.windows[i]
  if(possibleSlots(m.gaps,m.timestamps.at(-1)).length)return w
  assert.equal(w.sound,null)
  return {...w,modelSeconds:0,fitSeconds:0}
 })
 return {local,gpu,quality,delivery:{trace:timing.trace,fitted:fitted.length,
  fixed:playbackSummary(fixed),twoPreparedSections:playbackSummary(measured),
  noGapEstimate:playbackSummary(projectPlayback(pruned))}}
}

if(import.meta.main) console.log(JSON.stringify(summarize(process.argv[2],process.argv[3]),null,2))
