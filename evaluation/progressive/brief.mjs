// The operator can refresh the owner report as each private report arrives.
// Only checked aggregate numbers appear here. Never echo notebook text.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {summarize} from './summary.mjs'
import {gpuFolders} from './telemetry.mjs'

const runs={feature:['His Girl Friday',662,36],full:['Sintel',111,111]}
export function describeRun(job,{gpu,quality,delivery}){
 const [name,expected,labels]=runs[job]
 const label=gpu?.provider==='modal'?' (Modal)':gpu?.provider==='colab'?' (Colab)':''
 const title='### '+name+label+'\n\n'
 if(!gpu||typeof gpu==='string')return title+'Awaiting a validated GPU report.'
 const {sections,setup,analysis,measured:{p95,overEight},proposals,failed}=gpu
 const {audited,specific,opportunities,vague,unverified,priorAcrossCuts}=quality
 const count=(...ns)=>assert.ok(ns.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=expected))
 const seconds=(...ns)=>assert.ok(ns.every(n=>Number.isFinite(n)&&n>=0))
 assert.equal(sections,expected)
 assert.equal(audited,labels)
 count(specific,opportunities,vague,unverified,priorAcrossCuts,overEight,proposals,failed)
 assert.ok(specific<=opportunities&&opportunities<=audited)
 seconds(setup,analysis,p95)
 const setupText=gpu.warmStart?'The GPU was already warm. ':'GPU setup took '+setup+' s. '
 const scope=gpu.provider==='colab'?'Inference ran inside Colab. Browser transfer and network latency were not measured. ':''
 const analysisText=title+scope+setupText+'Analysis took '+analysis+' s over '+sections+
  ' windows, with a p95 of '+p95+' s, '+overEight+' over eight seconds and '+failed+' unavailable. The agent proposed '+proposals+' lines.\n\n'+
  'Across '+audited+' reference windows, the agent described '+specific+' of '+opportunities+
  ' labelled actions specifically. There were '+vague+' vague and '+unverified+' unverified proposals, with prior context retained across '+
  priorAcrossCuts+' labelled cuts. The memory and timestamp checks passed. These checks cannot rule out all spoilers.\n\n'
 if(!delivery||typeof delivery==='string')return analysisText+'Awaiting speech measurements before estimating playback.'
 const {fitted,twoPreparedSections:{startup,lateWindows,lateLines,deliverable,worstDelay}}=delivery
 count(fitted,lateWindows,lateLines,deliverable)
 seconds(startup,worstDelay)
 assert.equal(deliverable+lateLines,fitted)
 assert.ok(fitted<=proposals)
 return analysisText+'Playback projection after preparing two windows in '+startup+' s. '+lateWindows+
  ' windows missed their start, with a maximum delay of '+worstDelay+' s. Of '+fitted+' lines that fit dialogue gaps, '+
  deliverable+' on time and '+lateLines+' late. '+(gpu.provider==='modal'?
   'This projection includes model round trips. Browser transfer and playback jitter remain unmeasured.':
   'This combines independent stage timings and excludes transfer and network jitter.')
}
if(import.meta.main){
 const jobs=Object.keys(runs),provider=process.argv[2]??'kaggle'
 const received=job=>existsSync(gpuFolders(job,provider).output+'/unspoiled-results.json')
 if(jobs.some(received))console.log(jobs.map(job=>describeRun(job,received(job)?summarize(job,provider):{})).join('\n\n'))
}
