// Real local measurements feed a clock projection. This is not a live GPU
// stream. The isolated run omits browser transfer, scheduling jitter and seeks.
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {probeMedia,prepareWindow,fitSpeech} from '../../progressive-media.mjs'
import {gpuFolders,validProvider,verifyProvider} from './telemetry.mjs'
import * as S from '@sentry/node'

const valid=x=>Number.isFinite(x)&&x>=0
const check=value=>{if(!value)throw Error('Invalid progressive measurement')}
export function movieWindow(index,duration){
  const start=index*8,end=Math.min(start+8,duration)
  check(Number.isSafeInteger(index)&&index>=0&&valid(duration)&&start<end)
  return {start,end,timestamps:[start,start+2,start+4].filter(t=>t<end)}
}
export function projectPlayback(costs,startup){
  check(Array.isArray(costs)&&costs.length>0)
  const seconds=costs.map(({start,end=start+8,mediaSeconds,modelSeconds,fitSeconds,line},i)=>{
    check(start===8*i&&[mediaSeconds,modelSeconds,fitSeconds].every(valid))
    check(end>start&&end<=start+8)
    check(line===null||valid(line)&&line>=start&&line<end)
    return mediaSeconds+modelSeconds+fitSeconds
  })
  // Two prepared windows enable playback. Beyond three in-flight windows,
  // wait for playback to bring the next start inside the 24s horizon.
  startup??=seconds.slice(0,2).reduce((a,b)=>a+b,0)
  check(valid(startup))
  let ready=0,lateWindows=0,lateLines=0,deliverable=0
  const windows=costs.map(({start,line},index)=>{
    const began=Math.max(ready,start<24?0:startup+start-24)
    ready=began+seconds[index]
    const lateBy=Math.max(0,ready-startup-start)
    if(lateBy)lateWindows++
    const late=line!==null&&ready>startup+line
    if(late)lateLines++
    else if(line!==null)deliverable++
    return {index,began,ready,lateBy,late}
  })
  return {startup,lateWindows,lateLines,deliverable,windows}
}

const filmFor=job=>job==='feature'?{
  input:'.local/progressive/feature/film.mp4',duration:5291.84,
  samples:'a48ab00f3f59e1ac22c03f6214834b16a9907f746ffe35b6851d1082670e83d5',
  sourceHash:'78d45753dac2771e765e608d9894219a3532f24cac3ab1438aa8b06dcf0f0f27'
}:{
  input:'.local/transfer/sintel.mp4',duration:888,
  samples:'b0dc28f00d7f982c4c01307d0c80a492582e24a134d082eb3484e71bc7913d37',
  sourceHash:'24820089e5882c604eec07d6a2382ab28d28a951909aea29b0ab63fb63d80299'
}
const parse=path=>JSON.parse(readFileSync(path))
const save=(path,value)=>writeFileSync(path,JSON.stringify(value),{mode:0o600,flag:'wx'})
const checkpointRows=(path,rows)=>{
  const temp=path+'.'+process.pid+'.tmp'
  save(temp,rows)
  renameSync(temp,path)
}
const trace=(stage,fn)=>S.startNewTrace(()=>S.startSpan({op:'progressive.measure',
  name:'Measure progressive '+stage},async span=>{
  const result=await fn(span)
  span.setAttribute('progressive.windows',result.length)
  return {trace:span.spanContext().traceId,windows:result}
}))
const timed=(name,index,fn)=>S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool '+name,
  attributes:{'gen_ai.tool.name':name,'gen_ai.operation.name':'execute_tool','progressive.window':index}},
  async span=>{
    const start=performance.now()
    const value=await fn()
    const seconds=(performance.now()-start)/1000
    span.setAttributes({'progressive.seconds':seconds,'progressive.usable':Boolean(value)})
    return {value,seconds}
  })

async function prepare(folder,job){
  const {input,sourceHash,duration}=filmFor(job)
  check(createHash('sha256').update(readFileSync(input)).digest('hex')===sourceHash)
  const media=await probeMedia(input)
  check(Math.abs(media.duration-duration)<.0001&&media.hasAudio)
  const count=Math.ceil(duration/8)
  const checkpoint=folder+'/media.partial'
  const windows=existsSync(checkpoint)?parse(checkpoint):[]
  const resumed=windows.length
  check(Array.isArray(windows)&&resumed<=count&&!existsSync(folder+'/measured.json'))
  for(const [i,row] of windows.entries()){
    const {start,end,timestamps}=movieWindow(i,duration)
    check(row.index===i&&row.start===start&&row.end===end&&valid(row.seconds))
    check(row.timestamps.length===timestamps.length&&row.timestamps.every((t,j)=>t===timestamps[j]))
    for(const list of [row.gaps,row.speech]){
      check(Array.isArray(list)&&list.every(s=>s.start>=row.start&&s.end<=row.end&&s.start<s.end))
    }
  }
  const result=await trace('sampling',async span=>{
    // Carry forward the elapsed times of any earlier work accurately. No
    // artificial spans or invented wall clocks for windows sampled offline.
    span.setAttributes({'progressive.resumed':resumed,
      'progressive.prior_seconds':windows.reduce((a,b)=>a+b.seconds,0)})
    for(let index=resumed;index<count;index++){
      const {start,end,timestamps}=movieWindow(index,duration)
      const {value:{frames,gaps,speech},seconds}=await timed('sample_movie',index,
        ()=>prepareWindow(input,{start,end,media}))
      check(frames.length===timestamps.length&&frames.every((f,j)=>f.at===timestamps[j]))
      windows.push({index,start,end,seconds,gaps,speech,timestamps:frames.map(f=>f.at)})
      checkpointRows(checkpoint,windows)
      if(index%20===0)console.log('Verified window',index)
    }
    return windows
  })
  save(folder+'/measured.json',{...result,resumed})
  return result.trace
}

export function verifyWindow(m,w,i,duration){
  const {start,end,timestamps}=movieWindow(i,duration)
  check(m.index===i&&w.index===i&&m.start===start&&w.start===start&&m.end===end&&w.end===end)
  check(valid(m.seconds)&&valid(w.seconds)&&Array.isArray(w.events)&&w.events.length<=1)
  check(m.timestamps.length===timestamps.length&&m.timestamps.every((t,j)=>t===timestamps[j]))
  for(const event of w.events){
    check(event.at===timestamps.at(-1)&&typeof event.text==='string'&&
      event.text.length<=160&&/^[A-Z][a-z]*(?: [a-z]+){1,12}\.$/.test(event.text))
  }
}

export function verifySpeechCheckpoint(cached,provider,run,trace,count){
  check(validProvider(provider))
  check(provider==='kaggle'||typeof run==='string'&&run.length>0)
  // Existing Kaggle and Modal checkpoints have no provider field.
  check(cached.provider===provider||(['kaggle','modal'].includes(provider)&&cached.provider===undefined))
  check(cached.run===run&&cached.trace===trace)
  check(Array.isArray(cached.rows)&&cached.rows.length<=count)
}

async function render(film,provider){
  const {media:source,output:folder}=gpuFolders(film,provider)
  const {samples,duration}=filmFor(film),count=Math.ceil(duration/8)
  const media=parse(source+'/measured.json')
  const report=parse(folder+'/unspoiled-results.json')
  verifyProvider(report,provider)
  const job=report.jobs[0]
  check(job.digest===samples&&report.protocol==='unspoiled-story-1'&&report.benchmark==='progressive-v1')
  check(report.jobs.length===1&&job.windows.length===count&&media.windows.length===count)
  for(let i=0;i<count;i++)verifyWindow(media.windows[i],job.windows[i],i,duration)
  const spoken=folder+'/spoken'
  mkdirSync(spoken,{mode:0o700,recursive:true})
  const checkpoint=spoken+'/fit.partial'
  const cached=existsSync(checkpoint)?parse(checkpoint):{provider,run:job.run,trace:media.trace,rows:[]}
  check(!existsSync(spoken+'/timing.json'))
  verifySpeechCheckpoint(cached,provider,job.run,media.trace,count)
  const rows=cached.rows
  const timing=await trace('speech',async span=>{
    span.setAttribute('progressive.inference_compute',provider)
    span.setAttribute('progressive.resumed',rows.length)
    for(let i=rows.length;i<count;i++){
      const m=media.windows[i],w=job.windows[i]
      const event=w.events[0]
      let fitSeconds=0,line=null,sound=null
      if(event){
        const {value,seconds}=await timed('fit_speech',i,()=>fitSpeech({text:event.text,at:event.at,gaps:m.gaps}))
        fitSeconds=seconds
        if(value){
          const {start,end,duration,audio,text}=value
          check(text===event.text&&start>=event.at&&end<=m.end&&end>=start+duration&&duration>0)
          check(m.gaps.some(g=>g.start<=start&&end<=g.end)&&!m.speech.some(s=>s.start<end&&s.end>start))
          const wav=Buffer.from(audio,'base64'),file=String(i).padStart(3,'0')+'.wav'
          check(wav.length===44+wav.readUInt32LE(40)&&wav.readUInt32LE(40)/48000===duration)
          const path=spoken+'/'+file
          if(existsSync(path))check(readFileSync(path).equals(wav))
          else writeFileSync(path,wav,{flag:'wx',mode:0o600})
          line=start
          sound={start,end,duration,file,text}
        }
      }
      rows.push({index:i,start:m.start,end:m.end,mediaSeconds:m.seconds,modelSeconds:w.seconds,fitSeconds,line,sound})
      if(event||i%20===0)checkpointRows(checkpoint,cached)
    }
    span.setAttributes({'progressive.proposed':job.windows.filter(w=>w.events.length).length,
      'progressive.fit':rows.filter(r=>r.sound).length})
    return rows
  })
  timing.mediaTrace=media.trace
  timing.provider=provider
  timing.run=job.run
  timing.measured=projectPlayback(timing.windows)
  timing.fixed=projectPlayback(timing.windows,16)
  save(spoken+'/timing.json',timing)
  console.log('Projected playback',timing.measured.startup,timing.measured.deliverable,
    timing.measured.lateWindows,timing.measured.lateLines)
  return timing.trace
}

if(import.meta.main){
  const [task,job='full',provider='kaggle']=process.argv.slice(2)
  check(['prepare','render'].includes(task))
  const {media}=gpuFolders(job,provider)
  const {hosted}=await import('../../pipeline.mjs')
  check(hosted&&process.env.NODE_ENV!=='production')
  const id=await (task==='prepare'?prepare(media,job):render(job,provider))
  const flushed=await S.flush(30000)
  const receipts=readFileSync('.local/transport.jsonl','utf8').trim().split('\n')
    .map(row=>JSON.parse(row)).filter(item=>item.trace===id)
  console.log('SDK trace',id,'flushed',flushed,'transport',receipts.map(item=>item.status))
  check(flushed&&receipts.length>0&&receipts.every(({status})=>status>=200&&status<300))
}
