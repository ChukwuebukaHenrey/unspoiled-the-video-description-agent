// Offline only. Run after the private report has arrived.
// node evaluation/progressive/feature-audit.mjs .local/progressive-gpu/feature/unspoiled-results.json
// Append --delivery to compare the paired measured.json and spoken/timing.json.
// Pass measured.json --gaps for a capacity check independent of inference.
import {readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {auditWindows} from './continuity.mjs'
import {labels,featureDigest} from './feature-audit-labels.mjs'

const count=662,duration=5291.84
const boundary=part=>Math.floor(count*part/6)

// The fixed column uses actual observed times. Early and late are what-if
// release clocks, not model measurements. Do not sum gaps across speech.
export function measureGaps(media){
  const check=ok=>{if(!ok)throw Error('Invalid feature media measurements')}
  check(media.windows?.length===count)
  const thresholds=[0.25,1,1.5,2]
  const slots=media.windows.map(({index,start,end,timestamps,gaps,speech},i)=>{
    const expected=[0,2,4].map(dt=>8*i+dt).filter(t=>t<duration)
    check(index===i&&start===i*8&&end===Math.min(start+8,duration)&&timestamps.length===expected.length)
    check(expected.every((t,j)=>t===timestamps[j]))
    check([gaps,speech].every(list=>list.every(s=>start<=s.start&&s.start<s.end&&s.end<=end)))
    check(!gaps.some(g=>speech.some(s=>s.start<g.end&&s.end>g.start)))
    const room=at=>Math.max(0,...gaps.map(g=>g.end-Math.max(g.start,at)))
    const kind=labels.find(l=>l.start===start)?.kind
    return {start,kind,early:room(start+2),fixed:room(timestamps.at(-1)),late:room(start+5)}
  })
  const summarize=rows=>{
    const counts=mode=>thresholds.map(s=>rows.filter(r=>r[mode]>=s).length)
    return {windows:rows.length,fixed:counts('fixed'),early:counts('early'),late:counts('late')}
  }
  return {thresholds,samples:media.windows.reduce((n,w)=>n+w.timestamps.length,0),
    feature:summarize(slots),actions:summarize(slots.filter(r=>r.kind==='action')),
    independent:slots.filter(r=>r.kind)}
}

function auditSegments({spans,traces,windows},errors){
  const check=(ok,message)=>{if(!ok)errors.push({message})}
  check(traces.length===6&&new Set(traces).size===6,'expected six distinct traces')
  const seen=new Set(),ids=new Set()
  const tools=windows.map(()=>[]),calls=windows.map(()=>[])
  const segments=Array.from({length:6},(_,part)=>{
    const first=boundary(part),limit=boundary(part+1),trace=traces[part]
    const rows=spans.filter(s=>s.trace_id===trace)
    const roots=rows.filter(s=>s.op==='gen_ai.invoke_agent'),root=roots[0]
    check(roots.length===1&&!root?.parent_span_id&&root?.attributes?.['progressive.segment']===part,
      'incorrect segment root or order')
    const parents=new Map()
    let found=0,emitted=0
    for(const s of rows){
      const i=s.attributes?.['progressive.window']
      check(!!s.span_id&&!ids.has(s.span_id),'missing or duplicate span ID')
      ids.add(s.span_id)
      const parent=parents.get(s.parent_span_id)
      parents.set(s.span_id,s)
      if(s===root)continue
      if(!Number.isInteger(i)||i<first||i>=limit){
        check(false,'window assigned to the wrong trace')
        continue
      }
      if(s.op==='progressive.window'){
        const w=windows[i]
        check(parent&&parent===root&&!seen.has(i)&&i===first+found,'wrong window parent, order or duplicate')
        check(w.action===s.attributes['progressive.action']&&w.reason===s.attributes['progressive.reason']&&
          w.reviewed===s.attributes['progressive.reviewed'],'span disagrees with its window')
        seen.add(i)
        found++
        if(w.events?.length)emitted++
      }else{
        const expected=s.op==='gen_ai.chat'?'gen_ai.execute_tool':s.op==='gen_ai.execute_tool'?'progressive.window':null
        check(expected&&parent?.op===expected&&parent.attributes['progressive.window']===i,
          'tool or model span crosses window or segment')
        const a=s.attributes
        if(s.op==='gen_ai.execute_tool')tools[i].push(a['gen_ai.tool.name'])
        if(s.op==='gen_ai.chat'){
          const stage=a['story.stage']
          calls[i].push(stage)
          check(stage===parent?.attributes['gen_ai.tool.name']&&a['story.role']===(stage==='observe'?'primary':'review'),
            'model trace does not match the tool')
          if(!a['progressive.failed']){
            check(['input','output'].every(k=>{
              const n=a['gen_ai.usage.'+k+'_tokens']
              return Number.isSafeInteger(n)&&n>=0
            }),'token counters missing from a completed model call')
          }
        }
      }
    }
    check(found===limit-first,'segment omits a window')
    return {part,from:first*8,through:Math.min(duration,limit*8),windows:found,emitted}
  })
  for(const [i,w] of windows.entries()){
    const expected=['still','stale','invalid_frames'].includes(w.reason)?[]:
      w.reviewed?['observe','inspect']:['observe']
    check([tools[i],calls[i]].every(list=>list.length===expected.length&&list.every((v,j)=>v===expected[j])),
      'missing or duplicate observation or recheck')
  }
  check(ids.size===spans.length&&seen.size===count,'unassigned span or missing window')
  return segments
}

function deliverySummary(windows,details,{timing,media}){
  const check=ok=>{if(!ok)throw Error('Inconsistent feature playback evidence')}
  const {measured}=timing
  check(media.trace&&media.trace===timing.mediaTrace&&Number.isFinite(measured.startup)&&measured.startup>=0)
  check([media.windows,timing.windows,measured.windows].every(rows=>rows.length===windows.length))
  const totals={fitted:0,late:0,noFit:0,projected:0,sampleProjected:0,sampleSupported:0}
  for(const [i,w] of windows.entries()){
    const m=media.windows[i],t=timing.windows[i],p=measured.windows[i]
    check([m,t].every(row=>row.index===i&&row.start===w.start&&row.end===w.end))
    check(p.index===i&&Number.isFinite(p.ready)&&p.ready>=0)
    const event=w.events[0],line=t.sound
    if(!line){
      check(t.line===null&&!p.late)
      if(event)totals.noFit++
      continue
    }
    check(event&&line.text===event.text&&t.line===line.start&&line.start>=event.at&&line.end<=w.end&&
      line.duration>0&&line.start+line.duration<=line.end)
    check(m.gaps.some(g=>g.start<=line.start&&line.end<=g.end)&&
      !m.speech.some(s=>s.start<line.end&&s.end>line.start))
    check(p.late===(p.ready>measured.startup+line.start))
    totals.fitted++
    if(p.late){totals.late++;continue}
    totals.projected++
    if(details[i].verdict!=='ungraded')totals.sampleProjected++
    if(details[i].verdict==='supported')totals.sampleSupported++
  }
  return totals
}

export function auditFeature(report,playback){
  const job=report?.jobs?.[0]
  if(report?.benchmark!=='progressive-v1'||report.protocol!=='unspoiled-story-1'||
    report.jobs?.length!==1||job?.digest!==featureDigest||!Array.isArray(job.windows)||
    job.windows.length!==count||!Array.isArray(job.spans)||!Array.isArray(job.traces))
    throw Error('Expected the complete pinned 662-window feature report')

  // No context reset between traces. The structural checks cover every
  // window, including those without independent visual labels.
  const {details,...all}=auditWindows(job.windows,labels,duration)
  const segments=auditSegments(job,all.errors)
  const sample=details.filter(d=>d.verdict!=='ungraded')
  const evaluatedEmissions=sample.filter(d=>d.text).length
  const previous=new Map()
  let repeatsWithinMinute=0,maxGap=0,last=0
  for(const d of details){
    if(!d.text)continue
    if(d.at-previous.get(d.text)<=60)repeatsWithinMinute++
    previous.set(d.text,d.at)
    maxGap=Math.max(maxGap,d.at-last)
    last=d.at
  }
  // Sparse narration, especially through credits, can be intentional.
  // Repetition after a cut also needs contextual review.
  return {...all,duration,segments,audited:sample.length,evaluatedEmissions,
    ungradedEmissions:all.emitted-evaluatedEmissions,repeatsWithinMinute,
    longestProposalGap:Math.max(maxGap,duration-last),
    delivery:playback&&deliverySummary(job.windows,details,playback),
    details:sample.map(d=>all.errors.length?{...d,text:undefined}:d)}
}

if(import.meta.main){
  const path=process.argv[2]
  if(!path)throw Error('Supply the private feature benchmark JSON path')
  const load=filename=>JSON.parse(readFileSync(filename,'utf8'))
  const playback=process.argv.includes('--delivery')?{
    media:load(join(dirname(path),'measured.json')),
    timing:load(join(dirname(path),'spoken','timing.json'))
  }:undefined
  const result=process.argv.includes('--gaps')?measureGaps(load(path)):auditFeature(load(path),playback)
  console.log(JSON.stringify(result,null,2))
  if(result.errors?.length)process.exitCode=1
}
