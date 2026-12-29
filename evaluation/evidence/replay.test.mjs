// Re-run decisions from actual model outputs with the production controller.
// This is an integrity test. It is never counted as another inference.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {decide} from '../../agent.mjs'
import {decide as original} from '../agent/original.mjs'
import {cues} from '../../policy.mjs'

const here=path.dirname(fileURLToPath(import.meta.url))
const root=path.resolve(here,'../..')
const runs=process.env.EVIDENCE_RUNS||path.join(here,'runs')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const cases=read(path.join(here,'charade.json'))
const second=read(path.join(here,'holdout/inputs.json'))
const key=read(path.join(here,'holdout/labels.json'))

function setup(id){
 if(id==='warmup'||id.startsWith('C')){
  const [scene,line,seconds,expected]=id==='warmup'?[0,'A man is outside.',1]:cases[Number(id.slice(1))-1]
  const cue=cues.find(c=>c.id==='V'+scene)
  // Recorded outputs only. Neither image bytes nor a live model are needed.
  const images=()=>[0,1,2].map(i=>({type:'test_slot',slot:cue.id+'-'+i}))
  return {cue,line,seconds,images,expected}
 }
 const {scene,line,seconds,gap}=second.find(row=>row.id===id)
 const cue={id,project:'holdout',start:0,reveal:gap,gap,name:''}
 const images=()=>[0,1,2].map(i=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+
  fs.readFileSync(path.join(here,'holdout',scene+'-'+i+'.jpg'),'base64')}}))
 return {cue,line,seconds,images,expected:key[id]}
}

test('The second film has four balanced, isolated pairs and no embedded answers',()=>{
 assert.equal(second.length,8)
 for(const [i,r] of second.entries()){
  assert.equal(r.id,'H'+(i+1))
  assert.deepEqual(Object.keys(r).sort(),['gap','id','line','scene','seconds'])
 }
 for(const c of 'ABCD'){
  const pair=second.filter(r=>r.scene===c)
  assert.deepEqual(pair.map(r=>key[r.id]).sort(),['KEEP','REWRITE'])
  assert.equal(pair[0].gap,pair[1].gap)
  assert.equal(pair[0].seconds,pair[1].seconds)
 }
})

for(const model of ['4B','9B'])for(const protocol of ['original','evidence']){
 test(model+' '+protocol+' reproduces every recorded action, including misses',async()=>{
  const file=path.join(runs,model+'-'+protocol+'.json')
  const rows=read(file)
  const selected=protocol==='original'?[]:cases.map((_,i)=>'C'+(i+1))
  const ids=['warmup',...selected,...second.map(r=>r.id)]
  assert.deepEqual(rows.map(r=>r.id),ids)
  // Preserve the old input identities across both models. Only the
  // retained holdout can still be checked against actual picture bytes.
  const retired=rows.slice(0,1+selected.length).map(r=>{
   const {cue,line,seconds}=setup(r.id)
   return [cue.id,cue.gap,cue.start,cue.reveal,line,seconds,r.fingerprint]
  })
  const historical=protocol==='original'?
   'e7a458274cfedd2328cd1db6447d2efe182c42b308f13aeca3e465cf4a2a2122':
   '075408f3a425066560efd53c8df4769d9147074a1bdf2046ea7d3b1cff942fe1'
  assert.equal(createHash('sha256').update(JSON.stringify(retired)).digest('hex'),historical)
  for(const [index,r] of rows.entries()){
   assert.equal(r.protocol,protocol)
   assert.equal(r.case,index)
   assert.ok(r.modelName.includes(model))
   const {cue,line,seconds,images}=setup(r.id)
   if(r.id.startsWith('H')){
    const fp=createHash('sha256').update(JSON.stringify([cue.id,cue.gap,cue.start,cue.reveal,line,seconds,images()])).digest('hex')
    assert.equal(r.fingerprint,fp)
   }
   const calls=[...r.calls]
   if(calls.some(c=>c.output===null)){
    assert.equal(calls.at(-1).output,null)
    assert.equal(r.action,'HOLD')
    assert.equal(r.reason,'incomplete')
    continue
   }
   const result=await (protocol==='original'?original:decide)({cue,line,seconds,images,chat:req=>{
    const got=calls.shift()
    assert.ok(got,r.id)
    assert.equal(got.stage,req.stage)
    assert.ok(got.usage.total_tokens>0)
    if(req.choices)assert.ok(req.choices.includes(got.output))
    if(req.images){
     assert.deepEqual(req.images,images())
     assert.equal(req.prompt.includes(line),false)
    }
    return got.output
   }})
   assert.equal(calls.length,0)
   for(const [k,v] of Object.entries(result))assert.deepEqual(r[k],v,r.id+' '+k)
   if(protocol==='evidence'&&r.action==='KEEP')assert.equal(r.inspections.at(-1).verdict,'YES')
   if(r.proposed==='NOT_RUN')assert.equal(r.calls.length,0)
  }
 })
}

test('Demo scores and actions agree with raw records and the independent keys',()=>{
 const published=read(path.join(root,'public/comparison.json'))
 assert.equal(published.rows.length,16)
 const allTraces=new Set()
 for(const m of ['4B','9B']){
  const baseline=read(path.join(here,'../agent',m+'.json')).slice(1)
  const more=read(path.join(runs,m+'-original.json')).slice(1)
  const fresh=read(path.join(runs,m+'-evidence.json')).slice(1)
  for(const [i,row] of published.rows.entries()){
   const {line,seconds,expected}=setup(row.id)
   assert.deepEqual([row.expected,row.line,row.seconds],[expected,line,seconds])
   for(const [key,source] of [['before',baseline.concat(more)[i]],['after',fresh[i]]]){
    const v=row[m][key]
    assert.deepEqual([v.action,v.trace,v.seconds,v.inspections],[source.action,source.trace,source.seconds,source.inspections||[]])
    assert.equal(v.calls,source.calls.length)
    assert.ok(!allTraces.has(v.trace))
    allTraces.add(v.trace)
   }
  }
  const rows=published.rows
  for(const [name,set] of [['Charade',rows.slice(0,8)],['Tears of Steel',rows.slice(8)],['Combined',rows]]){
   for(const stage of ['before','after']){
    const scores=published.summary[m].scores[name][stage]
    assert.equal(scores.n,set.length)
    assert.equal(scores.correct,set.filter(r=>r[m][stage].action===r.expected).length)
    assert.equal(scores.unsafe,set.filter(r=>r.expected!=='KEEP'&&r[m][stage].action==='KEEP').length)
    assert.equal(scores.false_alarm,set.filter(r=>r.expected==='KEEP'&&r[m][stage].action!=='KEEP').length)
   }
  }
 }
 assert.equal(allTraces.size,64)
})

test('The follow-up uses the reserved pairs once per observer and reports reuse explicitly',()=>{
 const runs=read(path.join(here,'diagnostic-results.json'))
 const labels=read(path.join(here,'reserve/labels.json'))
 const fixtures=read(path.join(here,'reserve/inputs.json'))
 const seen=new Map()
 assert.equal(runs.length,28)
 for(const r of runs){
  for(const call of r.calls){
   assert.equal(seen.has(call.key),call.reused)
   if(call.reused)assert.equal(seen.get(call.key),call.output)
   seen.set(call.key,call.output)
  }
 }
 assert.equal(seen.size,62)
 for(const [version,correct] of [['wide',6],['motion',5]]){
  const sample=runs.filter(r=>r.variant===version&&r.id.startsWith('R'))
  assert.deepEqual(sample.map(r=>r.id),fixtures.map(r=>r.id))
  assert.equal(sample.filter(r=>r.action===labels[r.id]).length,correct)
  assert.equal(sample.filter(r=>r.action==='KEEP'&&labels[r.id]!=='KEEP').length,0)
 }
 for(const [prefix,correct] of [['C',6],['H',7]]){
  const batch=runs.filter(r=>r.variant==='wide'&&r.id.startsWith(prefix))
  assert.equal(batch.length,8)
  assert.equal(batch.filter(r=>r.action===setup(r.id).expected).length,correct)
 }
})
