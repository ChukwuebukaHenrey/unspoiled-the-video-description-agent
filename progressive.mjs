import {randomBytes} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import * as S from '@sentry/node'
import {runInference} from './inference-queue.mjs'
import {createProgressiveAgent} from './progressive-agent.mjs'
import {possibleSlots} from './progressive-media.mjs'

const interval=8, horizon=24
const models={'4B':['Qwen3VL-4B-Instruct-Q4_K_M',18821],'9B':['Qwen3.5-9B-Q4_K_M',18742]}
const trace=(name,fn)=>S.startNewTrace(()=>S.startSpan({name:'invoke_agent '+name,op:'gen_ai.invoke_agent',
 attributes:{'gen_ai.agent.name':name,'gen_ai.operation.name':'invoke_agent'}},fn))
const tool=(name,fn)=>S.startSpan({name:'execute_tool '+name,op:'gen_ai.execute_tool',
 attributes:{'gen_ai.tool.name':name,'gen_ai.operation.name':'execute_tool'}},fn)
const failure=span=>span.setStatus({code:2,message:'internal_error'})

// llama.cpp binds its listener before the weights and image encoder are
// ready. Probe with no media so a cold boot cannot silently eat the scene.
export async function waitForModel(port,signal,{
 poll=async()=>{
  const response=await fetch('http://127.0.0.1:'+port+'/health',{
   signal:AbortSignal.any([signal,AbortSignal.timeout(5000)]),redirect:'error'})
  await response.body?.cancel()
  return response
 },delay=()=>sleep(2000,undefined,{signal})}={}){
 for(let i=0;i<80;i++){
  signal.throwIfAborted()
  const {status}=await poll()
  if(status===200)return i
  if(status!==503)break
  await delay()
 }
 throw Error('Model unavailable')
}

export function inferLocal({model,prompt,images,signal,responseGrammar,maxTokens,stage}){
 const [name,port]=models[model]
 return runInference(async()=>{
  await tool('model_ready',async span=>{
   const waits=await waitForModel(port,AbortSignal.any([signal,AbortSignal.timeout(165000)]))
   span.setAttribute('progressive.warmup_polls',waits)
  })
  return S.startSpan({name:'chat '+name,op:'gen_ai.chat',attributes:{
  'gen_ai.operation.name':'chat','gen_ai.request.model':name,'gen_ai.provider.name':'llama.cpp',
  'progressive.stage':stage,'progressive.frame_count':images.length}},async span=>{
  const response=await fetch('http://127.0.0.1:'+port+'/v1/chat/completions',{
   method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.any([signal,AbortSignal.timeout(180000)]),
   body:JSON.stringify({model:name,temperature:0,seed:42,max_tokens:maxTokens,grammar:responseGrammar,
    cache_prompt:false,chat_template_kwargs:{enable_thinking:false},messages:[{role:'user',content:[
     {type:'text',text:prompt},...images.map(image=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+image}}))
    ]}]})
  })
  if(!response.ok)throw Error('Model unavailable')
  const {usage,choices}=await response.json()
  if(usage)span.setAttributes({'gen_ai.usage.input_tokens':usage.prompt_tokens,'gen_ai.usage.output_tokens':usage.completion_tokens})
  return choices?.[0]?.finish_reason==='stop'?choices[0].message.content?.trim():null
  })
 },signal)
}

export function validSpeech(line,event,window){
 return !!line&&line.text===event.text&&line.audio&&Number.isFinite(line.start)&&Number.isFinite(line.end)&&
   line.end>line.start&&line.start>=event.at&&line.end<=window.end&&line.start>=window.start&&
   window.gaps.some(gap=>line.start>=gap.start&&line.end<=gap.end)
}

// Each seek gets a new controller, an empty agent memory, and a new delivery
// queue. Never let an in-flight model or TTS response commit into the next one.
export function createSession({source,duration,time,probeMedia,prepareWindow,prepareShotWindow,fitSpeech,infer=inferLocal,review}){
 let closed=false,media,error,traceId,epoch,through,from,windows=0,skips=0,playing=false,late=0
 let lines=[],history=[],count=0,failures=0,consecutiveFailures=0
 let lastFailed=false,noGap=0
 let playback
 const lifetime=new AbortController()
 const statusTrace=(span,attributes={})=>{
  traceId=span.spanContext().traceId
  span.setAttributes({'progressive.windows':windows,'progressive.delivered':count,'progressive.late':late,
   'progressive.skips':skips,'progressive.failures':failures,'progressive.no_gap':noGap,'progressive.bytes':source.stats().bytes,
   ...(playback&&{'progressive.browser_finished':playback.finished,
    'progressive.browser_interrupted':playback.interrupted,'progressive.browser_waits':playback.waits}),...attributes})
 }
 function fail(message){
  error=message
  lines=[]
  history=[]
  lifetime.abort()
  epoch.controller.abort()
  source.close()
 }
 function reset({catchUp=false}={}){
  if(epoch){
   epoch.controller.abort()
   if(media)source.interrupt()
  }
  const controller=new AbortController()
  epoch={controller,agent:createProgressiveAgent({infer,review,tool,signal:controller.signal}),running:false,seekFloor:time}
  from=through=Math.floor(time/interval)*interval
  lines=[]
  lastFailed=false
  if(!catchUp)history=[]
 }
 function pump(){
  if(closed||error||!media||epoch.running||through>=duration||through>=time+horizon)return
  const run=epoch
  const signal=run.controller.signal
  const start=through,end=Math.min(duration,start+interval)
  const waitsAtStart=playback?.waits??0
  run.running=true
  void trace('Progressive description',async root=>{
   statusTrace(root,{'progressive.start':start,'progressive.end':end,
    'progressive.compute':'workspace','progressive.playing':playing})
   try{
    const sample=prepareShotWindow??prepareWindow
    const window=await tool('sample_movie',()=>sample(source.url,{start,end,signal,media,seekFloor:run.seekFloor}))
    signal.throwIfAborted()
    const earliest=prepareShotWindow?Math.max(run.seekFloor,start-2):start
    if(window.frames.some(f=>f.at<earliest||f.at>=end||!Number.isFinite(f.at)))throw Error('Bad frame')
    // A sampler can consider a later observation and decide to discard it.
    // That choice is itself evidence and may not affect earlier playback.
    const last=window.frames.at(-1)?.at??start
    const release=window.observedThrough??last
    if(!Number.isFinite(release)||release<Math.max(start,last)||release>=end)throw Error('Bad observation time')
    root.setAttributes({'progressive.frames':window.frames.length,'progressive.gaps':window.gaps.length,
     'progressive.sampling':prepareShotWindow?'shot_trial':'fixed','progressive.observe_until':release})
    const possible=window.frames.length>=2&&possibleSlots(window.gaps,release).length>0
    let result
    if(possible){
     result=await run.agent.processChunk({frames:window.frames,signal,cut:window.cut===true||run.breakContinuity})
     run.breakContinuity=false
    }else{
     // Don't carry a guess about the same person through unseen footage.
     // Earlier, completed narration is still available for questions.
     run.breakContinuity=true
     const reason=window.frames.length>=2?'no_gap':'insufficient_frames'
     if(reason==='no_gap')noGap++
     result={action:'noop',reason,events:[],reviewed:false}
    }
    signal.throwIfAborted()
    root.setAttributes({'progressive.action':result.action,'progressive.reviewed':result.reviewed,'progressive.reason':result.reason})
    lastFailed=result.reason==='unavailable'
    if(lastFailed){
     failure(root)
     failures++
     skips++
     // Catch-up can reset the playhead between slow requests. Only explicit
     // user seeks and healthy observations break a sequence of outages.
     if(++consecutiveFailures>=2){
      statusTrace(root)
      fail('The description model is unavailable. Try again or continue with the original audio.')
      return
     }
    }else if(possible&&result.reason!=='still')consecutiveFailures=0
    for(const observed of result.events){
     if(observed.at<last||observed.at>=end)continue
     const event={...observed,at:Math.max(release,observed.at)}
     const line=await tool('fit_speech',()=>fitSpeech({...event,gaps:window.gaps,signal}))
     signal.throwIfAborted()
     if(!validSpeech(line,event,{...window,start,end})||history.at(-1)?.end>line.start){skips++;continue}
     if(line.start<time){late++;continue}
     lines.push({...line,id:randomBytes(8).toString('hex')})
     history.push({start:line.start,end:line.end,text:line.text})
     if(history.length>128)history.shift()
     count++
    }
    windows++
    through=end
    // The movie is already paused when we learn that waiting was necessary.
    // Count the edge once, without misclassifying later sections or manual pauses.
    const held=(playback?.waits??0)>waitsAtStart
    statusTrace(root,{'progressive.buffer_seconds':through-time,'progressive.held_playback':held,
     'progressive.missed_deadline':held || (time>start&&playing)})
    if(through+interval<=time){
     skips+=Math.floor((time-through)/interval)
     reset({catchUp:true})
    }
   }catch{
    if(signal.aborted){root.setAttribute('progressive.cancelled',true);return}
    failure(root)
    fail('The description service could not finish this section. Try again or continue with the original audio.')
   }finally{
    run.running=false
    if(!closed&&!error)setImmediate(pump)
   }
  })
 }
 reset()
 void trace('Open progressive movie',async root=>{
  statusTrace(root)
  try{
   const info=await tool('probe_movie',()=>probeMedia(source.url,{signal:lifetime.signal}))
   if(closed)return
   if(!Number.isFinite(info.duration)||Math.abs(info.duration-duration)>2||info.duration<=0)throw Error('Duration mismatch')
   media=info
   duration=Math.min(duration,media.duration)
   time=Math.min(duration,time)
   if(time>=duration)from=through=duration
   statusTrace(root,{'progressive.duration':duration})
   pump()
  }catch{
   if(closed)return
   failure(root)
   fail('Unable to open this movie for descriptions. Choose a compatible MP4 or MOV file.')
  }
 })
 return {
  completed(at){
   return Number.isFinite(at)&&at>=0&&at<=duration
    ?history.filter(line=>line.end<=at).map(line=>({...line})):[]
  },
  status(update){
   if(update){
    time=Math.min(duration,update.time)
    playback=update.playback??playback
    playing=update.playing===true
    if(update.seek&&!error&&!closed){
     consecutiveFailures=0
     reset()
     void trace('Seek progressive movie',span=>statusTrace(span,{'progressive.position':time}))
    }
    lines=lines.filter(line=>line.start>=time)
    pump()
   }
   const state=error?'error':!media?'probing':through>=duration?'ended':through-time>=16?'ready':'processing'
   return {state,error,duration,from,through,windows,skips,failures,lastFailed,noGap,late,count,trace:traceId,
    lines:lines.filter(line=>!update?.known?.includes(line.id))}
  },
  stop(counts){
   if(closed)return
   playback=counts??playback
   closed=true
   lifetime.abort()
   epoch.controller.abort()
   source.close()
   lines=[]
   history=[]
   void trace('Stop progressive movie',span=>statusTrace(span))
  }
 }
}
