// Install only the three licensed comparison excerpts. Never walk the
// project store or copy private uploader metadata into the sample package.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {read,save} from '../../story-tools.mjs'
import {checkBatch} from './results.mjs'
const trial=['targeted','independent','structured','repeat'].find(name=>process.argv.includes('--'+name))
const names=['telephone','llamigos','holdout']
const allowed=[
 '69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79',
 '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2',
 'c655e5b37a27f996019e22235ee4f40c8bb4354d49cabb291ff6d859fd166602']
const evidence=read('evaluation/next/'+(trial||'hosted')+'.json').clips
const inputs=trial?[trial]:['short','batch']
let n=0
for(const name of inputs){
 const folder='.local/gpu-'+name,report=read(folder+'/unspoiled-results.json')
 const jobs=checkBatch(report,report.jobs.map((_,i)=>folder+'/'+i))
 for(const {job,dir} of jobs){
  const source=read(dir+'/source.json')
  const meta=read(dir+'/input.json'),record=evidence[names[n]]
  assert.equal(meta.digest,allowed[n])
  assert.equal(record.source,meta.digest)
  assert.equal(source.name,'')
  assert.equal(source.reveal,61)
  assert.equal(job.digest,meta.normalized)
  const traces=[meta.trace,...job.traces]
  assert.deepEqual(traces,Object.values(record.traces).slice(0,7).map(r=>r.trace))
  assert(Object.values(record.traces).every(r=>r.remoteMatched))
  const target='data/sample/gpu/'+names[n++]
  fs.mkdirSync(target,{recursive:true})
  fs.copyFileSync(dir+'/film.mp4',target+'/film.mp4')
  const shots=job.survey.shots.map(({index,start,end})=>({index,start,end}))
  const events=job.suggestions.events.map(({index,begin,end,seen,line,priority,steps,decision,reason,
   lead,bounded,contact,fact})=>({index,begin,end,seen,line,priority,steps,decision,reason,lead,bounded,
    contact:contact?.state?{state:contact.state}:undefined,fact:fact?.verified?{verified:true}:undefined}))
  const text=JSON.stringify({events})
  assert(!text.includes(meta.id)&&!text.includes(job.run)&&!text.includes('"approved"'))
  save(target+'/example.json',{source,survey:{frames:job.survey.frames,shots},events,traces,
   attempt:trial||'first',sha256:job.digest})
 }
}
assert.equal(n,3)
