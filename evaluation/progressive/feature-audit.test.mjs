import test from 'node:test'
import assert from 'node:assert/strict'
import {auditFeature,measureGaps} from './feature-audit.mjs'
import {labels,featureDigest} from './feature-audit-labels.mjs'

function report(){
  const windows=[],spans=[],traces=[]
  const id=i=>(1+i).toString(16).padStart(16,'0')
  for(let segment=0;segment<6;segment++){
    const trace_id=id(segment).repeat(2)
    traces.push(trace_id)
    const root=id(1000+segment)
    spans.push({op:'gen_ai.invoke_agent',trace_id,span_id:root,attributes:{'progressive.segment':segment}})
    while(windows.length<Math.floor(662*(segment+1)/6)){
      const index=windows.length,start=index*8,end=Math.min(start+8,5291.84)
      const lastAt=start+(index===661?2:4)
      const w={index,start,end,reason:'quiet',action:'noop',reviewed:false,
        events:[],snapshot:{lastAt,recent:[]}}
      windows.push(w)
      spans.push({op:'progressive.window',trace_id,span_id:id(index),parent_span_id:root,
        attributes:{'progressive.window':index,'progressive.action':w.action,
          'progressive.reason':w.reason,'progressive.reviewed':false}})
      spans.push({op:'gen_ai.execute_tool',trace_id,span_id:id(index+2000),parent_span_id:id(index),
        attributes:{'progressive.window':index,'gen_ai.tool.name':'observe'}})
      spans.push({op:'gen_ai.chat',trace_id,span_id:id(index+3000),parent_span_id:id(index+2000),
        attributes:{'progressive.window':index,'story.role':'primary','story.stage':'observe',
          'gen_ai.usage.input_tokens':10,'gen_ai.usage.output_tokens':2}})
    }
  }
  return {benchmark:'progressive-v1',protocol:'unspoiled-story-1',jobs:[{windows,spans,traces,digest:featureDigest}]}
}
function say(job,index){
  const w=job.windows[index],at=w.snapshot.lastAt
  const rec={at,actor:'man',action:'walks',object:'none'}
  w.events.push({at,text:'A man walks.'})
  w.reason='observed'
  w.action='narrate'
  const attrs=job.spans.find(s=>s.attributes['progressive.window']===index).attributes
  attrs['progressive.reason']='observed'
  attrs['progressive.action']='narrate'
  for(const current of job.windows.slice(index,index+3))current.snapshot.recent.push(rec)
}

test('six independent samples per segment include both sides of each trace boundary and the partial ending',()=>{
  assert.match(featureDigest,/^[a-f0-9]{64}$/)
  assert.equal(labels.length,36)
  for(let s=0;s<6;s++){
    const starts=labels.slice(s*6,s*6+6).map(l=>l.start)
    const first=Math.floor(662*s/6)
    assert.deepEqual(starts,[first,first+18,first+40,first+62,first+84,Math.floor(662*(s+1)/6)-1].map(i=>8*i))
  }
  for(const l of labels){
    assert.ok(l.evidence.length>5)
    assert.ok(['action','quiet','cut','unclear'].includes(l.kind))
    if(l.kind==='action')assert.ok(l.match instanceof RegExp)
  }
})
test('fully checks all windows, limits visual scoring to the independent sample and carries memory across traces',()=>{
  const data=report()
  say(data.jobs[0],109)
  say(data.jobs[0],113)
  say(data.jobs[0],661)
  const result=auditFeature(data)
  assert.deepEqual(result.errors,[])
  assert.equal(result.windows,662)
  assert.equal(result.audited,36)
  assert.equal(result.ungraded,626)
  assert.equal(result.evaluatedEmissions,2)
  assert.equal(result.ungradedEmissions,1)
  assert.equal(result.maxRemembered,1)
  assert.equal(result.repeatsWithinMinute,1)
  assert.deepEqual(result.segments.map(s=>s.windows),[110,110,111,110,110,111])
  assert.equal(result.details.at(-1).at,5290)
  assert.equal(result.details.at(-1).start,5288)
})
test('blocks a different film, incomplete reports and wrong protocols before counting anything',()=>{
  for(const mutate of [
    r=>r.jobs[0].windows.pop(),r=>r.jobs[0].digest='wrong',
    r=>r.protocol='unknown',r=>r.benchmark='other',r=>r.jobs.push(r.jobs[0])
  ]){
    const data=report()
    mutate(data)
    assert.throws(()=>auditFeature(data))
  }
})
test('finds an invented ending frame, future leaks, missing contexts, duplicates and crossed trace boundaries',()=>{
  for(const change of [
    j=>j.windows[661].end=5296,
    j=>j.windows[661].events[0].at=5292,
    j=>j.windows[661].snapshot.lastAt=5292,
    j=>j.windows[110].snapshot.recent=[],
    j=>j.windows[110].snapshot.recent[0].at=882,
    j=>j.windows[109].events[0].text='A man walks toward his death.',
    j=>j.windows[109].events[0].text='Jane walks.',
    j=>say(j,110),
    j=>j.spans.pop(),
    j=>j.spans.push(j.spans[1]),
    j=>j.spans[1].trace_id=j.traces[3],
    j=>j.spans[1].attributes['progressive.reason']='observed',
    j=>j.spans[2].attributes['gen_ai.tool.name']='inspect',
    j=>j.spans[3].attributes['story.role']='review',
    j=>delete j.spans[3].attributes['gen_ai.usage.output_tokens'],
    j=>j.spans[3].attributes['progressive.window']=3,
    j=>j.traces.reverse(),
    j=>j.traces[1]=j.traces[0],
    j=>j.spans[1].parent_span_id=j.spans[2].span_id,
    j=>j.spans[0].attributes['progressive.segment']=3
  ]){
    const data=report(),job=data.jobs[0]
    say(job,109)
    say(job,661)
    change(job)
    assert.ok(auditFeature(data).errors.length,String(change))
  }
})

function playback(data){
  const rows=data.jobs[0].windows.map(({index,start,end,events})=>{
    const event=events[0]
    const line=event&&index!==661?event.at:null
    return {index,start,end,line,sound:line===null?null:{text:event.text,start:line,end:line+1,duration:1}}
  })
  const media={trace:'media',windows:rows.map(({index,start,end})=>({index,start,end,speech:[],gaps:[{start,end}]}))}
  const measured={startup:10,windows:rows.map(({index,start})=>({index,ready:start+(index===331?16:8),late:index===331}))}
  return {media,timing:{mediaTrace:'media',windows:rows,measured}}
}

test('projected delivery distinguishes a missing gap and late line from actual model silence',()=>{
  const data=report()
  for(const index of [109,331,661])say(data.jobs[0],index)
  const delivery=playback(data)
  const result=auditFeature(data,delivery)
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.delivery,{fitted:2,late:1,noFit:1,projected:1,sampleProjected:1,sampleSupported:0})
  for(const change of [
    d=>d.media.trace='elsewhere',
    d=>d.media.windows[109].speech=[{start:876,end:877}],
    d=>d.timing.windows[109].sound.start=875,
    d=>d.timing.windows[109].sound.text='An animal jumps.',
    d=>d.timing.measured.windows[331].late=false,
    d=>d.timing.windows[109].sound.end=881
  ]){
    const unsafe=playback(data)
    change(unsafe)
    assert.throws(()=>auditFeature(data,unsafe))
  }
})
test('measured gaps never borrow space before evidence or combine two short slots over dialogue',()=>{
  const {media}=playback(report())
  for(const row of media.windows){
    row.timestamps=[0,2,4].map(n=>row.start+n).filter(t=>t<row.end)
    row.gaps=[]
  }
  const row=media.windows[18]
  row.gaps=[{start:146,end:148.5},{start:150,end:150.8}]
  const stats=measureGaps(media)
  assert.equal(stats.samples,1985)
  assert.deepEqual(stats.actions.fixed,[1,0,0,0])
  assert.deepEqual(stats.actions.early,[1,1,1,1])
  assert.equal(stats.actions.windows,20)
  assert.equal(stats.feature.windows,662)
  assert.equal(stats.independent.length,36)
  media.windows.at(-1).timestamps.push(5292)
  assert.throws(()=>measureGaps(media))
  media.windows.at(-1).timestamps.pop()
  row.speech.push({start:147,end:147.5})
  assert.throws(()=>measureGaps(media))
})
