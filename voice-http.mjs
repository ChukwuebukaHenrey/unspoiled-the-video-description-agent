// Agent turns only log fixed categories, timings, model identifiers and token
// counts. Audio, text, film content and names are never Sentry attributes.
import {readFileSync,statSync} from 'node:fs'
import recorded from './rights/files.json' with {type:'json'}
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {createHash,createHmac,randomUUID} from 'node:crypto'
import * as S from '@sentry/node'
import {model} from './visual.mjs'
import {runInference} from './inference-queue.mjs'
import {planTurn,consult,forgetContext} from './voice-companion.mjs'
import {classifyScope} from './voice-scope.mjs'
import {readDialogue} from './voice-dialogue.mjs'
import {handleProgressive} from './progressive-http.mjs'
import {library,device} from './public/voice-library.js'
import {stopReply} from './public/voice-intent.js'

const run=promisify(execFile)
const tracks=new Map()
const answerBudgetMs=2500
// Bounded in memory. Never retain typed requests, device media or inferred
// details. Re-run the full playhead check before each synthesis lookup.
const sampleAudio=new Map()
const verified=new Map()
const sampleDuration={bowl:43.375,telephone:21.708333,meadow:23.958333}
function recordedSample(path){
 try{
  const {ino,mtimeNs,ctimeNs,size}=statSync(path,{bigint:true})
  const revision=[ino,mtimeNs,ctimeNs,size].join(':')
  if(verified.get(path)===revision)return true
  const ok=createHash('sha256').update(readFileSync(path)).digest('hex')===recorded[path]?.sha256
  if(ok)verified.set(path,revision)
  return ok
 }catch{return false}
}
function matchingSample(item,player,time){
 const length=sampleDuration[item]
 if(time>length+.05)return false
 if(player&&Object.hasOwn(player,'duration')&&
  (!Number.isFinite(player.duration)||Math.abs(player.duration-length)>.05))return false
 const entry=library.find(x=>x.id===item)
 return recordedSample('data'+entry.src)&&recordedSample('data'+entry.track)&&recordedSample('data/sample/dialogue/lines.json')
}
const clientEvents=new Set(['select','play','pause','stop','stop_descriptions','restart','seek','volume','mute','picker','question','list','help','unknown','cancel','mic','ended','file','media','capture','speech','captions','clear'])
const states=new Set(['done','error','denied','empty','blocked','cancelled','timeout','unsupported','busy','ready','started'])
const replies={
 list:'Choose By the fire, The telephone, or In the meadow. Say play, then the title.',
 help:'Say play the telephone, pause, or choose a movie. Ask what just happened, then ask why. Say clear context to start a new conversation.',
 clear:'Context cleared. Ask a new question.',
 picker:'Use the Choose movie button to select a file on your device.',
 unknown:'I didn’t catch that. Try play, pause, or what just happened?',
 cancel:'Cancelled.'
}
const commandHash=text=>createHash('sha256').update(text).digest('hex')
const fail=(status,message)=>Object.assign(new Error('Voice request rejected'),{status,publicMessage:message})
const invalid=()=>fail(400,'Please try that command again.')
const limit=850000
const elapsed=start=>Math.max(0,Math.round(performance.now()-start))
const category=(set,key)=>set.has(key)?key:'unknown'
const tool=(name,fn)=>S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool '+name,
 attributes:{'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':name}},async span=>{
  const result=await fn(span)
  if(result?.outcome==='unavailable')failure(span)
  return result
 })
const failure=span=>span.setStatus({code:2,message:'internal_error'})

export function readCues(id){
 if(!tracks.has(id)){
  const entry=library.find(item=>item.id===id)
  if(!entry)return []
  const vtt=readFileSync('data'+entry.track,'utf8').trim().replace(/\r/g,'')
  const seconds=s=>s.split(':').reduce((acc,n)=>acc*60+Number(n),0)
  const cues=vtt.split(/\n\n+/).slice(1).map(section=>{
   const [stamp,...lines]=section.split('\n')
   const [start,end]=stamp.split(' --> ').map(seconds)
   if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)throw invalid()
   return Object.freeze({start,end,text:lines.join(' ')})
  })
  tracks.set(id,Object.freeze(cues))
 }
 return tracks.get(id)
}

// Resample at 4 fps by discarding frames, never by looking for a nearby
// future image. Only the last image whose presentation time <= cutoff survives.
async function sampleFrame(id,time,signal){
 const item=library.find(item=>item.id===id)
 if(!item||time>90)return null
 return tool('inspect_past_frame',async()=>{
  // Keep original presentation timestamps and discard later frames before
  // reversing the selected thumbnails to take the most recent one.
  const bound=Math.floor(time*1000)/1000
  const {stdout}=await run('ffmpeg',['-loglevel','error','-threads','2','-t',String(bound+.001),'-i','data'+item.src,
   '-vf',"select='lte(t,"+bound+")*if(isnan(prev_selected_t),1,gte(t-prev_selected_t,0.23))',scale=448:-2,reverse",
   '-frames:v','1','-vcodec','mjpeg','-threads','1','-f','image2pipe','-'],
   {encoding:'buffer',maxBuffer:260000,timeout:10000,signal})
  return stdout.length?{at:bound,image:stdout.toString('base64')}:null
 })
}

// A queued turn has not called a model yet. Keep these timings disjoint.
async function infer(args){
 const wait=S.startInactiveSpan({name:'Wait for inference slot',op:'voice.queue'})
 let started=false
 try{
  return await runInference(()=>{
   started=true
   wait.end()
   return callModel(args)
  },args.signal)
 }finally{
  if(!started){
   const timedOut=args.signal?.reason?.name==='TimeoutError'
   wait.setAttribute('voice.failure',timedOut?'timeout':args.signal?.aborted?'cancelled':'queue')
   wait.setStatus({code:2,message:args.signal?.aborted&&!timedOut?'cancelled':'internal_error'})
   wait.end()
  }
 }
}

async function callModel({prompt,images,signal,choices:codes}){
 return S.startSpan({op:'gen_ai.chat',name:'chat '+model,attributes:{
  'gen_ai.operation.name':'chat','gen_ai.provider.name':'llama.cpp','gen_ai.request.model':model,
  'voice.image_count':images.length,'voice.task':codes?'evidence_selection':'vision'
 }},async span=>{
  let reason='transport'
  try{
   const result=await fetch('http://127.0.0.1:18821/v1/chat/completions',{
    method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({model,temperature:0,seed:42,max_tokens:48,
     ...(codes?{response_format:{type:'json_object',schema:{type:'object',properties:{choice:{type:'string',enum:codes}},required:['choice'],additionalProperties:false}}}:{}),
     messages:[{role:'user',content:[{type:'text',text:prompt},...images.map(image=>({
      type:'image_url',image_url:{url:'data:image/jpeg;base64,'+image}
     }))]}]})
   })
   if(!result.ok){
    reason='http_error'
    throw Error('Model unavailable')
   }
   reason='invalid_response'
   const {choices,usage}=await result.json()
   if(usage)span.setAttributes({'gen_ai.usage.input_tokens':usage.prompt_tokens,'gen_ai.usage.output_tokens':usage.completion_tokens})
   if(choices?.[0]?.finish_reason!=='stop'){
    reason='incomplete'
    throw Error('Incomplete observation')
   }
   const text=choices[0].message.content.trim()
   if(codes){
    // UNKNOWN is an allowed model decision. A broken response is an outage.
    const value=JSON.parse(text)
    if(!value||Object.keys(value).length!==1||!codes.includes(value.choice))throw Error('Invalid selection')
   }
   return text
  }catch(error){
   if(signal?.reason?.name==='TimeoutError'||error.name==='TimeoutError')reason='timeout'
   else if(signal?.aborted)reason='cancelled'
   span.setAttribute('voice.failure',reason)
   throw Error('Model request failed')
  }
 })
}

async function bodyOf(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers['sec-fetch-site']==='cross-site')throw invalid()
 if(Number(req.headers['content-length'])>limit)throw fail(413,'Recording too long. Try a shorter command.')
 const chunks=[]
 let size=0
 for await(const chunk of req){
  size+=chunk.length
  if(size>limit)throw fail(413,'Recording too long. Try a shorter command.')
  chunks.push(chunk)
 }
 try{
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if(!body||Array.isArray(body)||typeof body!=='object')throw invalid()
  return body
 }catch{throw invalid()}
}

function decode(data,max){
 if(typeof data!=='string'||data.length>max*1.34||data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw invalid()
 const bytes=Buffer.from(data,'base64')
 if(!bytes.length||bytes.length>max)throw invalid()
 return bytes
}

// Accept a single small canvas JPEG. Read its size before sending any bytes
// to the vision worker. Compressed size alone doesn't bound pixel count.
function checkStill(data){
 const b=decode(data,165000)
 if(b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)throw invalid()
 let size=false
 for(let i=2;i+4<b.length;){
  if(b[i]!==255)throw invalid()
  const marker=b[i+1],length=b.readUInt16BE(i+2)
  if(length<2||i+2+length>b.length)throw invalid()
  if(marker===0xda&&size)return
  if(marker===0xc0||marker===0xc2){
   if(size||length<8)throw invalid()
   const height=b.readUInt16BE(i+5),width=b.readUInt16BE(i+7)
   if(!height||!width||height>448||width>448)throw invalid()
   size=true
  }else if(![0xdb,0xc4,0xdd,0xfe].includes(marker)&&(marker<0xe0||marker>0xef))throw invalid()
  i+=2+length
 }
 throw invalid()
}

async function recognize(audio,signal){
 return tool('transcribe_command',async span=>{
  const bytes=decode(audio,390000)
  span.setAttribute('voice.audio_bytes',bytes.length)
  const {transcribe}=await import('./voice-asr.mjs')
  return S.startSpan({op:'gen_ai.transcribe',name:'transcribe speech',attributes:{
   'gen_ai.operation.name':'transcribe','gen_ai.provider.name':'local','gen_ai.request.model':'whisper-base.en'
  }},()=>transcribe(bytes,{signal}))
 })
}

// One-shot continuation for the client acknowledgement or a requested
// still. Only server-created trace headers are accepted. No user text is kept.
const tickets=new Map()
function remember(fields){
 const now=Date.now()
 for(const [key,value] of tickets)if(value.expires<now)tickets.delete(key)
 if(tickets.size>=256)tickets.delete(tickets.keys().next().value)
 const id=randomUUID(),headers=S.getTraceData()
 tickets.set(id,{...fields,expires:now+60000,link:{sentryTrace:headers['sentry-trace'],baggage:headers.baggage}})
 return id
}
function consume(id){
 const item=tickets.get(id)
 if(!item||item.expires<Date.now())return null
 tickets.delete(id)
 return item
}
const safeText=t=>typeof t==='string'&&t.trim().length>0&&t.length<=280&&!/[\u0000-\u001f]/.test(t)
const errors={
 ASR_NO_SPEECH:[422,'I didn’t hear any speech. Try again or type a command.'],
 ASR_INVALID_AUDIO:[400,'I couldn’t hear that recording. Try again.'],
 ASR_BUSY:[429,'The microphone service is busy. Try again shortly.'],
 ASR_TIMEOUT:[504,'Listening timed out. Try again or type a command.'],
 ASR_UNAVAILABLE:[503,'Speech recognition is unavailable. You can type a command instead.']
}

async function spoken(reply,signal,sample){
 return tool('speak_reply',async span=>{
  try{
   const key=sample&&sample+':'+commandHash(reply)
   let wav=key&&sampleAudio.get(key)
   span.setAttribute('voice.sample_audio_hit',!!wav)
   if(!wav){
    const {speakReply}=await import('./voice-speak.mjs')
    wav=await speakReply(reply,{signal})
    if(key){
     if(sampleAudio.size>=8)sampleAudio.delete(sampleAudio.keys().next().value)
     sampleAudio.set(key,wav)
    }
   }
   span.setAttribute('voice.reply_bytes',wav.length)
   return wav.toString('base64')
  }catch{
   failure(span)
   return null
  }
 })
}

async function decide(body,follow,root,signal){
 const item=body.item
 const {time}=body
 const local=item==='local'
 if(!(local||library.some(x=>x.id===item))||!Number.isFinite(time)||time<0||time>(local?86400:90))throw invalid()
 if(body.audio!==undefined&&(body.text!==undefined||follow)||
    body.image!==undefined&&follow?.kind!=='frame'||body.captions!==undefined&&follow?.kind!=='captions')throw invalid()
 const voice=body.audio!==undefined
 root.setAttributes({'voice.source':local?'device':'example','voice.input':follow?.kind??(voice?'microphone':'keyboard')})
 const text=voice?await recognize(body.audio,signal):body.text
 if(!safeText(text))throw voice?fail(...errors.ASR_NO_SPEECH):invalid()
 const items=local||body.hasLocal===true?[...library,device]:library
 const scope=await tool('check_scope',()=>classifyScope(text))
 root.setAttribute('voice.scope',scope)
 const intent=await tool('interpret_command',()=>planTurn(text,items,item,scope))
 const {action}=intent
 const result={action}
 root.setAttribute('voice.action',category(clientEvents,action))
 const permitFrame=local&&body.permitFrame===true
 const permitCaptions=local&&body.permitCaptions===true
 // The one-time ticket already binds a follow-up to this movie. The browser
 // does not need to share the session capability again with a frame or quote.
 const movie=follow?follow.movie:
  local&&typeof body.movieSession==='string'&&/^[a-f0-9]{32}$/.test(body.movieSession)?body.movieSession:undefined
 const context=typeof body.context==='string'&&body.context.length===36?body.context:undefined
 if(follow&&(!local||voice||body.at!==time||!follow.hash||follow.context!==context||
  body.movieSession!==undefined&&body.movieSession!==follow.movie||
  (follow.kind==='frame'?!permitFrame:!permitCaptions)||
  follow.hash!==commandHash(text)||time!==follow.time||action!=='question'))throw invalid()
 if(action==='question'&&!local&&!matchingSample(item,body.player,time)){
  forgetContext(context)
  root.setAttribute('voice.outcome','timing_mismatch')
  return {action,outcome:'unknown',source:'none',ticket:remember({action}),
   reply:'I don’t know. This cut may have different timing. Use Back 10 seconds to replay.'}
 }
 if(action==='question'){
  let {cues,dialogue}=await tool('limit_to_playhead',span=>{
   const completed=c=>c.start>=0&&c.end<=time
   const cues=scope==='in'?(movie?handleProgressive.completed(movie,time):readCues(item)).filter(completed):[]
   const dialogue=scope==='in'?readDialogue(item).filter(completed):[]
   span.setAttributes({'voice.completed_lines':cues.length,'voice.completed_dialogue':dialogue.length})
   return {cues,dialogue}
  })
  const frames=[]
  if(follow?.kind==='frame'){
   await tool('validate_device_frame',()=>checkStill(body.image))
   frames.push({at:time,image:body.image})
  }
  if(follow?.kind==='captions'){
   if(!Array.isArray(body.captions)||body.captions.length>6)throw invalid()
   const {recentCaptions}=await import('./public/voice-captions.js')
   dialogue=await tool('limit_device_captions',()=>recentCaptions(body.captions,time))
  }
  // One deadline covers frame extraction, queue time and any successive
  // model calls. A model timeout must not abort the replay response itself.
  const deadline=AbortSignal.timeout(answerBudgetMs)
  const budget=AbortSignal.any([deadline,signal])
  const answer=await tool('answer_scene',()=>consult({question:intent.text,scope,item,time,
   player:body.player,cues,dialogue,context,movie,frames,infer,signal:budget,tool,combined:intent.combined,
   permitFrame,permitCaptions:!follow&&permitCaptions,checkedCaptions:follow?.kind==='captions',inspect:()=>sampleFrame(item,time,budget)}))
  if(answer.request){
   if(follow)throw invalid()
   const kind=answer.request
   root.setAttribute('voice.outcome',kind+'_requested')
   return {action:kind,text,ticket:remember({kind,hash:commandHash(text),time,context,movie})}
  }
  root.setAttributes({'voice.outcome':answer.outcome,'voice.evidence':answer.source,'voice.topic':answer.topic||'scene',
    'voice.follow_up':!!answer.followUp,'voice.combined':!!answer.stayPaused})
  if(answer.outcome==='unavailable'){
   failure(root)
   const failureType=answer.topic==='evidence_selection'?'selection_unavailable':'vision_unavailable'
   root.setAttribute('voice.failure',signal.aborted?'cancelled':deadline.aborted?'timeout':failureType)
  }
  Object.assign(result,answer)
  if(local&&process.env.UNSPOILED_ALLOW_UPLOADS!=='1'&&answer.source==='app'&&
    /tap Start descriptions|then tap Start descriptions/i.test(answer.reply)){
   result.reply='Movie uploads are disabled in this workspace. Choose movie to play locally. Stop descriptions ends a transfer.'
  }
  if(['unknown','unavailable'].includes(result.outcome)){
   const reason=deadline.aborted?'That took too long.':result.reply
   result.reply='I don’t know. '+reason+' Use Back 10 seconds to replay.'
  }
 }else{
  Object.assign(result,await tool('plan_'+category(clientEvents,action),()=>{
   if(action==='clear')forgetContext(context)
   if(action==='select'){
    const name=items.find(entry=>entry.id===intent.id)?.title
    return {id:intent.id,autoplay:intent.autoplay,...(!intent.autoplay&&name?{reply:name+' is ready. Say play to start.'}:{})}
   }
   if(action==='pause')return {reply:'Paused.'}
   if(action==='stop'||action==='stop_descriptions'){
    // Cut off byte requests before synthesis. The browser also aborts its
    // transfer, including a pending start with no session token yet.
    // During a seek the old timeline is ineligible for answers. The stop
    // capability must never be used for evidence or bound to follow-ups.
    const revoke=movie??(typeof body.revokeSession==='string'&&/^[a-f0-9]{32}$/.test(body.revokeSession)?body.revokeSession:undefined)
    if(local&&revoke)handleProgressive.revoke(revoke)
    if(local||action==='stop')forgetContext(context)
    return {reply:stopReply(intent,local,body.player?.descriptions),...(local&&intent.stopSharing?{stopSharing:true}:{})}
   }
   if(action==='seek')return {seconds:intent.seconds}
   if(action==='mute')return {muted:intent.muted}
   if(action==='volume')return {delta:intent.delta}
   if(action==='list'&&items.length>library.length)return {reply:replies.list+' Your own movie is available too.'}
   return Object.hasOwn(replies,action)?{reply:replies[action]}:{}
  }))
 }
 if(voice)result.heard=text
 if(body.spoken===true&&result.reply){
  const sample=!local&&result.source==='narration'&&result.outcome==='answered'&&item
  result.audio=await spoken(result.reply,signal,sample)
  root.setAttribute('voice.synthesized',!!result.audio)
 }
 result.ticket=remember({action})
 return result
}

// Playback grouping is independent of the credential used to recall context.
// Never forward raw client identifiers, even when they look like UUIDs.
const playbackKey=randomUUID()
function playbackTrace(body){
 const id=body.playbackId
 if(typeof id!=='string'||!(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)))return
 return createHmac('sha256',playbackKey).update(id).digest('hex').slice(0,32)
}

let active=0
export async function handleVoice(req,res,send){
 const path=req.url
 if(req.method==='GET'&&path==='/voice/status'){
  const asr=await import('./voice-asr.mjs').catch(()=>null)
  if(asr?.asrReady())void asr.warmAsr().catch(()=>{})
  void import('./voice-speak.mjs').then(module=>module.warmSpeech()).catch(()=>{})
  return send(res,200,{microphone:asr?.asrReady()===true})
 }
 if(req.method!=='POST'||!['/voice/turn','/voice/event','/voice/frame','/voice/captions'].includes(path))return send(res,404,{})
 const controller=new AbortController()
 res.on('close',()=>{if(!res.writableEnded)controller.abort()})
 if(active>=8)return send(res,429,{error:'Voice agent is busy. Please try again.'})
 active++
 try{
  const body=await bodyOf(req)
  const follow=path==='/voice/turn'?null:consume(body.ticket)
  if(path!=='/voice/turn'&&body.ticket!==undefined&&!follow)throw invalid()
  const playback=playbackTrace(body)
  const linked=fn=>S.withIsolationScope(()=>{
   if(playback)S.setConversationId(playback)
   return follow?.link.sentryTrace?S.continueTrace(follow.link,fn):S.startNewTrace(fn)
  })
  if(path==='/voice/event'){
   const event=category(clientEvents,follow?.action||body.event)
   const status=category(states,body.status)
   const trace=await linked(()=>tool('player_'+event,span=>{
    if(event==='clear'&&status==='done')forgetContext(body.context)
    span.setAttributes({'voice.action':event,'voice.status':status,'voice.input':'player'})
    if(['error','denied','blocked','timeout'].includes(status))failure(span)
    return span.spanContext().traceId
   }))
   return send(res,200,{trace})
  }
  if(path!=='/voice/turn'&&(!follow?.hash||path!=='/voice/'+follow.kind))throw invalid()
  const start=performance.now()
  const result=await linked(()=>S.startSpan({op:'gen_ai.invoke_agent',name:'invoke_agent Unspoiled Voice',
   attributes:{'gen_ai.operation.name':'invoke_agent','gen_ai.agent.name':'Unspoiled Voice'}},async root=>{
   // Manual spans in streaming mode do not always inherit the SDK scope.
   const group=S.getIsolationScope().getScopeData().conversationId
   if(group)root.setAttribute('gen_ai.conversation.id',group)
   if(playback&&Number.isInteger(body.seekCount))root.setAttribute('voice.seek_count',Math.max(0,Math.min(100,body.seekCount)))
   const trace=root.spanContext().traceId
   try{
    const data=await decide(body,follow,root,controller.signal)
    return {status:200,data:{...data,trace}}
   }catch(e){
    failure(root)
    const ready=Object.hasOwn(errors,e.code)?errors[e.code]:null
    const status=ready?.[0]||e.status||503
    root.setAttribute('voice.failure',ready?e.code:controller.signal.aborted?'cancelled':status===400?'invalid':'unavailable')
    return {status,data:{trace,error:ready?.[1]||e.publicMessage||'That command could not finish. Try again or use the player controls.'}}
   }finally{root.setAttribute('voice.elapsed_ms',elapsed(start))}
  }))
  if(!res.destroyed)send(res,result.status,result.data)
 }catch(e){if(!res.destroyed)send(res,e.status||400,{error:e.publicMessage||'Invalid request.'})}
 finally{active--}
}
