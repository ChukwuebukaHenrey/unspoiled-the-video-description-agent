import {uploadEnabled,disabledMessage,confirmUpload} from './transfer-policy.js'
import {library,device} from './voice-library.js'
import {interpret,stopIntent,stopReply} from './voice-intent.js'
import {startMic} from './voice-mic.js'
import {initProgressive} from './progressive.js'
import {serveMovie} from './movie-source.js'

const $=id=>document.getElementById(id)
const film=$('film'),picker=$('library'),file=$('file'),talk=$('talk'),play=$('play')
const spoken=$('spoken'),share=$('share'),reply=$('reply'),hear=$('hear')
const shareCaptions=$('share-captions'),subtitleFile=$('caption-file')
let captions=[],conversation,expiry,captionVersion=0
let playbackId=crypto.randomUUID?.(),seekCount=0
function resetPlaybackTrace(){
 playbackId=crypto.randomUUID?.()
 seekCount=0
}
function setConversation(token,notifyServer=true){
 clearTimeout(expiry)
 if(notifyServer&&conversation&&conversation!==token)report('clear','done',undefined,conversation)
 conversation=token
 $('thread').hidden=!token
 if(token)expiry=setTimeout(()=>setConversation(),10*60*1000)
}
function resetCaptions(){
 captionVersion++
 captions=[]
 subtitleFile.value=''
 shareCaptions.checked=false
 $('subtitle-options').hidden=true
 $('remove-captions').hidden=true
 $('add-captions').textContent='Add subtitles'
}
const panel=talk.closest('section')
const entries=()=>local?[...library,device]:library
let selected=library[0],local=null,turn=null,lastAudio=null,context=null,sequence=0,answerAt=null
// Grants end with this page. Never restore a previous sharing checkbox.
const grants=new Set()
share.checked=shareCaptions.checked=false
$('frame-info').textContent='For visual questions, send one still per question to the self-hosted server at '+location.origin+'. This is separate from descriptions.'
$('caption-limit').textContent='Only enable this if you checked that these subtitles match this exact cut and timing. Send up to six finished lines from the last minute to '+location.origin+' per dialogue question.'
const describe=$('describe-local')
describe.disabled=true
uploadEnabled.then(enabled=>{
 describe.disabled=!enabled
 if(!enabled){
  $('description-privacy').textContent=disabledMessage
  $('description-wait').hidden=$('wait-descriptions').closest('label').hidden=true
 }
})
describe.addEventListener('click',event=>{
 if(progressive.enabled())return
 if(describe.disabled||!confirmUpload('your movie in parts, including sound and video, for descriptions until you press Stop descriptions (this may send the entire movie)')){
  event.stopImmediatePropagation()
  event.preventDefault()
  $('description-status').textContent='Descriptions are off. No movie sent.'
 }
},{capture:true})
function movieRequest(path,options){
 if(path==='/progressive/start'||path==='/progressive/data')options.headers['X-Unspoiled-Upload']='allow'
 return fetch(path,options)
}
const progressive=initProgressive({
 request:movieRequest,
 film,button:$('describe-local'),status:$('description-status'),
 progress:$('description-progress'),coverage:$('description-coverage'),
 wait:$('wait-descriptions'),playNow:$('description-resume'),stay:$('description-stay'),
 getFile:()=>selected.id==='local'&&film.src===selected.src ? selected.file : null,
 busy:()=>!!turn||document.hidden,beforeToggle:clearContext,resume:start,
 // Do not send another block until we know whether the viewer said stop.
 // This covers a newly issued ID even when /start raced with the microphone.
 serveMovie:(file,id,signal)=>serveMovie(file,id,signal,async(path,options)=>{
  if(path==='/progressive/data'){
   while(turn?.pendingIntent&&!signal.aborted)await turn.pendingIntent
   signal.throwIfAborted()
  }
  return movieRequest(path,options)
 })
})
const label=()=>selected.id==='local'?'your movie':selected.title
const clock=n=>{
 const secs=Math.max(0,Math.floor(n||0))
 return Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')
}
function show(text,voiced=false){
 reply.setAttribute('aria-live',voiced?'off':'polite')
 reply.textContent=text
}
function state(name='Ready',phase='idle'){
 $('state').textContent=name
 panel.toggleAttribute('data-busy',phase!=='idle')
 talk.dataset.phase=phase
 talk.querySelector('span').textContent=phase==='listen'?'Finish listening':phase==='wait'?'Cancel':phase==='speak'?'Stop reply':'Talk to Unspoiled'
}
function report(event,status='done',ticket,context){
 // Only categories and opaque references. No filenames, questions or transcripts.
 fetch('/voice/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event,status,ticket,context}),keepalive:true}).catch(()=>{})
}
async function post(path,payload,t){
 const res=await fetch(path,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(payload),signal:t.controller.signal})
 const data=await res.json()
 if(!res.ok)throw Object.assign(new Error('Agent unavailable'),{userMessage:data.error})
 return data
}
function encode(bytes){
 let str=''
 for(let n=0;n<bytes.length;n+=8192)str+=String.fromCharCode(...bytes.subarray(n,n+8192))
 return btoa(str)
}
function update(){
 const name=film.error?'Retry':film.ended?'Replay':!film.paused?'Pause':film.currentTime>0?'Resume':'Play'
 if(play.textContent!==name)play.textContent=name
 const position=clock(film.currentTime)+(Number.isFinite(film.duration)?' / '+clock(film.duration):'')
 if($('position').textContent!==position)$('position').textContent=position
}
function clearAnswer(){
 answerAt=null
 lastAudio=null
 hear.hidden=true
 $('heard').textContent=''
 $('heard').hidden=true
}
function finish(t,status='done'){
 if(turn!==t)return
 // An interrupted transcription might be a withdrawal. Err on the side of
 // privacy if a microphone request left the device but no decision arrived.
 if(t.awaitingDecision){
  withdraw(t,{action:'stop_descriptions',stopSharing:true})
  t.stopReply='Voice request interrupted. Movie sharing is off.'
 }
 t.releaseIntent?.()
 turn=null
 clearTimeout(t.timeout)
 clearTimeout(t.waitHint)
 $('notice').textContent=''
 t.controller.abort()
 t.capture?.cancel()
 t.sound?.stop()
 if(t.ticket)report(t.action||'question',status,t.ticket)
 state()
}
function cancel(resume=false){
 const t=turn
 if(!t)return
 finish(t,'cancelled')
 if(!t.ticket)report(t.capture?'mic':'cancel','cancelled')
 show(t.stopReply||'Cancelled.')
 if(resume&&t.prior)void start()
}
function begin(){
 const prior=turn?.prior??(!film.paused&&!film.ended)
 progressive.interrupt()
 cancel()
 film.pause()
 const t={item:selected.id,time:film.currentTime,prior,controller:new AbortController()}
 turn=t
 t.waitHint=setTimeout(()=>{
  if(turn!==t||talk.dataset.phase!=='wait'||t.capture)return
  $('notice').textContent='Still checking. Press Escape or use Cancel to stop.'
  show('Still checking. Press Escape or use Cancel to stop.',true)
  chime(550)
 },5000)
 t.timeout=setTimeout(()=>{
  if(turn!==t)return
  finish(t,'timeout')
  show(t.stopReply||'I don’t know. Use Back 10 seconds to replay.')
  report('cancel','timeout')
 },35000)
 return t
}
function unlock(){
 if(!spoken.checked)return
 try{
  if(!context||context.state==='closed')context=new (window.AudioContext||window.webkitAudioContext)()
  if(context.state!=='running')context.resume().catch(()=>{})
 }catch{}
}
function chime(frequency){
 // Keep cues shorter than the microphone's minimum speech window.
 if(!spoken.checked||context?.state!=='running')return
 try{
  const tone=context.createOscillator(),gain=context.createGain(),now=context.currentTime
  tone.frequency.value=frequency
  gain.gain.setValueAtTime(0,now)
  gain.gain.linearRampToValueAtTime(.055,now+.012)
  gain.gain.linearRampToValueAtTime(0,now+.044)
  tone.connect(gain).connect(context.destination)
  tone.onended=()=>{tone.disconnect();gain.disconnect()}
  tone.start(now)
  tone.stop(now+.047)
 }catch{}
}
async function speak(t,audio){
 if(turn!==t||!spoken.checked)return true
 if(!context||context.state!=='running')return false
 state('Speaking','speak')
 try{
  const bytes=Uint8Array.from(atob(audio),ch=>ch.charCodeAt(0))
  const buffer=await context.decodeAudioData(bytes.buffer)
  if(turn!==t)return false
  const source=context.createBufferSource()
  source.buffer=buffer
  source.connect(context.destination)
  await new Promise((resolve,reject)=>{
   source.onended=resolve
   try{source.start();t.sound=source}catch(error){source.disconnect();reject(error)}
  })
  source.disconnect()
  t.sound=null
  return true
 }catch{return false}
}
function choose(id,owner){
 const entry=id==='local'?local:library.find(x=>x.id===id)
 if(!entry)return
 progressive.reset()
 if(!owner||turn!==owner)cancel()
 film.pause()
 clearAnswer()
 setConversation()
 resetCaptions()
 sequence++
 resetPlaybackTrace()
 selected=entry
 picker.value=id
 const own=id==='local'
 $('film-name').textContent=entry.title
 $('edition').textContent=own?'From this device':entry.film+' · '+entry.edition
 $('device').hidden=!own
 share.checked=false
 film.setAttribute('aria-label',entry.title+', '+(own?'from device':entry.edition))
 film.src=entry.src
 update()
 show((own?'Your movie':entry.title)+' is ready. Press Play or say “Play.”')
}
async function start(){
 const seq=sequence
 try{
  if(film.error)film.load()
  if(film.ended)film.currentTime=0
  await film.play()
  return seq===sequence&&!film.paused&&!document.hidden
 }catch(error){
  if(seq!==sequence||error.name==='AbortError')return false
  show(film.error?'This video could not play. Try another file.':'Press Play to start the video. Your browser needs a tap first.')
  report('play','blocked')
  return false
 }
}
function seek(seconds){
 if(!Number.isFinite(film.duration))return 'Wait for the movie to load.'
 const target=Math.max(0,Math.min(film.duration,film.currentTime+seconds))
 film.currentTime=target
 return target===0?'Back at the beginning.':target===film.duration?'End of the movie.':'Moved to '+clock(target)+'.'
}
function frameAtPause(t){
 // Never take a frame from a new source, a seek in progress or a playing movie.
 if(selected.id!=='local'||!share.checked||turn!==t||!film.paused||film.seeking||
    film.currentTime!==t.time||film.readyState<2||!film.videoWidth)throw new Error('Frame unavailable')
 const canvas=document.createElement('canvas')
 const ratio=Math.min(1,448/Math.max(film.videoWidth,film.videoHeight))
 canvas.width=Math.max(1,Math.round(film.videoWidth*ratio))
 canvas.height=Math.max(1,Math.round(film.videoHeight*ratio))
 canvas.getContext('2d').drawImage(film,0,0,canvas.width,canvas.height)
 return canvas.toDataURL('image/jpeg',.82).split(',')[1]
}

// Drop the live transfer before waiting for speech. Calling reset is safe
// even if the session is still starting. A toggle could grant consent.
function withdraw(t,intent){
 if(t.stopReply)return
 const own=t.item==='local'
 t.stopReply=stopReply(intent,own,t.descriptions)
 clearTimeout(t.waitHint)
 if(own){
  progressive.reset()
  if(intent.stopSharing){
   share.checked=false
   shareCaptions.checked=false
  }
 }
 if(own||intent.action==='stop')setConversation()
 if(intent.action==='stop'){
  t.prior=false
  t.time=0 // the expected seek must not cancel the spoken acknowledgement
  film.currentTime=0
 }
}

async function execute(t,data){
 const {action}=data
 t.action=action
 t.ticket=data.ticket
 let resume=t.prior,feedback=data.reply
 switch(action){
  case 'select':{
   choose(data.id,t)
   resume=data.autoplay
   feedback=resume?'Playing '+label()+'.':data.reply||'Ready. Say play to start.'
   break
  }
  case 'question':
   answerAt=t.time
   if(data.stayPaused)resume=false
   if(data.context)setConversation(data.context)
   break
  case 'play':resume=true;feedback='Playing '+label()+'.';break
  case 'pause':resume=false;feedback='Paused at '+clock(film.currentTime)+'.';break
  case 'restart':film.currentTime=0;resume=true;feedback='Playing from the beginning.';break
  case 'stop':
  case 'stop_descriptions':
   withdraw(t,data)
   resume=t.prior
   feedback=t.stopReply
   break
  case 'seek':feedback=seek(data.seconds);resume=resume&&film.currentTime<film.duration;break
  case 'mute':film.muted=data.muted;feedback=film.muted?'Movie muted.':'Movie sound on.';break
  case 'volume':{
   const target=Math.max(0,Math.min(1,film.volume+data.delta))
   film.volume=target
   if(target>0)film.muted=false
   feedback=Math.abs(film.volume-target)<.01?'Volume '+Math.round(target*100)+' percent.':'Use the volume buttons on your device.'
   break
  }
  case 'picker':resume=false;$('choose').focus();break
  case 'list':resume=false;picker.focus();break
  case 'help':$('help').open=true;break
  case 'clear':resetPlaybackTrace();setConversation(undefined,false);break
 }
 if(data.heard){
  $('heard').hidden=false
  $('heard').textContent='You said “'+data.heard+'”'
 }
 if(data.audio&&spoken.checked){
  lastAudio={audio:data.audio,resume}
  show(feedback,true)
  const ok=await speak(t,data.audio)
  if(turn!==t)return
  if(!ok){
   hear.hidden=false
   show(feedback+' Tap Hear reply to listen.')
   finish(t,'blocked')
   report('speech','blocked')
   return
  }
 }else{
  show(feedback||'Try another command.')
  if(data.reply&&spoken.checked&&data.audio===null){
   $('notice').textContent='Spoken reply unavailable. The answer is on screen.'
   resume=false
  }
 }
 const ticket=t.ticket
 t.ticket=null
 finish(t)
 const ok=!resume||await start()
 report(action,ok?'done':'blocked',ticket)
}

function currentCut(){
 return !film.seeking&&Number.isFinite(film.duration)&&film.currentSrc===new URL(selected.src,location.href).href
}
async function submit(text){
 if(!currentCut()&&!stopIntent(text)){
  clearContext()
  show('Answers paused until this movie and its timing are ready. Use Back 10 seconds to replay.')
  return
 }
 const kind=text?'typed commands and questions':'microphone recordings'
 if(!grants.has(kind)){
  // Stopping must always work, even if text transmission was declined.
  const stop=stopIntent(text)
  if(stop){
   const t=begin()
   t.descriptions=t.item==='local'&&progressive.enabled()
   clearAnswer()
   withdraw(t,stop)
   show(t.stopReply)
   finish(t)
   $('command').value=''
   if(t.prior)void start()
   return
  }
  const alternative=text?'You can use the playback buttons instead.':'You can type instead of speaking.'
  if(!confirm('Send '+kind+' and player details, including playback time, to the self-hosted server at '+location.origin+' for answers and controls while this page is open? '+alternative)){
   show('Nothing sent. '+alternative)
   if(!text)$('command').focus()
   return
  }
  grants.add(kind)
 }
 if(text)$('command').value=''
 unlock()
 const t=begin()
 clearAnswer()
 let heard
 try{
  let audio
  if(!text){
   if(t.item==='local'&&progressive.enabled())t.pendingIntent=new Promise(done=>{t.releaseIntent=done})
   state('Opening microphone','wait')
   t.capture=startMic({onReady(){
    if(turn===t){state('Listening','listen');chime(740);$('notice').textContent='Listening.'}
   }})
   const blob=await t.capture.result
   if(turn!==t)return
   t.capture=null
   chime(490)
   audio=encode(new Uint8Array(await blob.arrayBuffer()))
  }
  if(turn!==t)return
  state(audio?'Transcribing':'Thinking','wait')
  show(audio?'Checking what you said…':'Checking your request…',true)
  const own=t.item==='local'
  const movieSession=own&&progressive.session()
  const revokeSession=own&&!movieSession&&progressive.sessionForRevocation()
  t.descriptions=own&&progressive.enabled()
  const params={playbackId,seekCount,item:t.item,time:t.time,spoken:spoken.checked,hasLocal:!!local,context:conversation,
   permitFrame:own&&share.checked,permitCaptions:own&&shareCaptions.checked&&!!captions.length,
   player:{duration:film.duration,volume:film.volume,muted:film.muted,rate:film.playbackRate,
    playing:t.prior,hasLocal:!!local,spoken:spoken.checked,share:own&&share.checked,
    descriptions:t.descriptions}}
  // A typed withdrawal takes effect even while the server is offline or
  // busy. Send the original session token so the server can also revoke it.
  const immediate=stopIntent(text)
  if(immediate){
   withdraw(t,immediate)
   show(t.stopReply,spoken.checked)
  }
  let data
  t.awaitingDecision=!!audio&&own&&(t.descriptions||params.permitFrame||params.permitCaptions)
  try{data=await post('/voice/turn',{...params,text,audio,...(movieSession?{movieSession}:revokeSession?{revokeSession}:{})},t)}
  catch(error){
   // Browser controls still work during network loss. Questions require the agent.
   const plain=error instanceof TypeError&&text&&/^(play|pause|resume|rewind|mute|unmute|stop|restart|go back|skip forward)( \d+ seconds?)?[.!]?$/i.test(text)
   const localAction=plain&&interpret(text,{items:entries(),selected:selected.id})
   if(immediate)data=immediate
   else if(localAction&&['select','play','pause','restart','stop','seek','mute','volume'].includes(localAction.action))data=localAction
   else throw error
  }
  if(turn!==t)return
  t.awaitingDecision=false
  if(data.action==='stop'||data.action==='stop_descriptions')withdraw(t,data)
  t.pendingIntent=null
  t.releaseIntent?.()
  if(immediate&&data.action!==immediate.action)data=immediate
  if(data.action==='frame'||data.action==='captions'){
   heard=data.text
   t.ticket=data.ticket
   const follow={...params,ticket:data.ticket,text:heard,at:t.time}
   if(data.action==='captions'){
    state('Checking dialogue','wait')
    const {recentCaptions}=await import('./voice-captions.js')
    if(turn!==t||!own||!params.permitCaptions||!shareCaptions.checked||!film.paused||film.seeking||t.time!==film.currentTime)throw Error('No subtitles')
    follow.captions=recentCaptions(captions,t.time)
   }else{
    state('Checking frame','wait')
    follow.image=frameAtPause(t)
   }
   data=await post('/voice/'+data.action,follow,t)
   if(audio)data.heard=heard
  }
  if(turn===t&&data.action==='question'&&(!currentCut()||film.currentTime!==t.time||selected.id!==t.item||film.duration!==params.player.duration)){cancel(t.prior);return}
  if(turn===t)await execute(t,data)
 }catch(error){
  if(turn!==t)return
  const failedMic=!!t.capture
  const hint={
   NotAllowedError:'Microphone permission was denied. Allow it in browser settings or type a command.',
   NotFoundError:'No microphone was found. You can type a command.',
   NotSupportedError:'Microphone unavailable in this browser. Type a command instead.',
   NoSpeechError:'I didn’t hear you. Tap Talk and try again.',
   TimeoutError:'Microphone timed out. Try again or type a command.',
   NotReadableError:'Microphone busy. Close other recording apps and try again.'
  }
  const status=error.name==='NotAllowedError'?'denied':error.name==='NoSpeechError'?'empty':'error'
  finish(t,status)
  report(failedMic?'mic':'question',status)
  const problem=error.userMessage||hint[error.name]||(heard?'No frame is available. Pause on a visible scene and try again.':'The voice agent is unavailable. Try typing a command or use the playback controls.')
  show(t.stopReply?problem+' '+t.stopReply:problem)
 }
}

function dictate(){
 if(turn){
  if(turn.capture&&talk.dataset.phase==='listen')turn.capture.stop()
  else cancel(true)
 }else void submit()
}
talk.onclick=dictate
$('ask').onsubmit=event=>{
 event.preventDefault()
 const command=$('command').value.trim()
 if(!command)return
 void submit(command)
}
hear.onclick=async()=>{
 if(!lastAudio)return
 unlock()
 const t=begin()
 t.prior=lastAudio.resume
 const ok=await speak(t,lastAudio.audio)
 if(turn!==t)return
 finish(t)
 if(ok){
  talk.focus()
  hear.hidden=true
  if(lastAudio.resume)void start()
 }else show('Audio could not start. Try your browser’s sound settings.')
 report('speech',ok?'done':'blocked')
}
spoken.onchange=()=>{
 if(!spoken.checked){
  if(turn?.sound)turn.sound.stop()
  hear.hidden=true
  reply.setAttribute('aria-live','polite')
 }
 try{localStorage.setItem('unspoiled.spoken',String(spoken.checked))}catch{}
}
spoken.checked=false
try{spoken.checked=localStorage.getItem('unspoiled.spoken')==='true'}catch{}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&turn){e.preventDefault();cancel(true)}
 if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='m'&&!e.repeat){
  e.preventDefault()
  dictate()
 }
})
play.onclick=async()=>{
 cancel()
 if(film.paused||film.ended||film.error){
  if(await start())show('Playing '+label()+'.')
 }else{film.pause();show('Paused at '+clock(film.currentTime)+'.')}
}
for(const [id,n] of [['back',-10],['forward',10]])$(id).onclick=()=>{
 cancel()
 show(seek(n))
}
picker.onchange=()=>{choose(picker.value);report('select')}
$('choose').onclick=()=>{
 cancel()
 progressive.interrupt()
 film.pause()
 file.value=''
 file.click()
 report('picker')
}
file.onchange=()=>{
 const video=file.files[0]
 if(!video)return
 if(video.size===0||video.type&&!video.type.startsWith('video/')){
  show('Please choose a nonempty video file.');report('file','error');return
 }
 if(local){progressive.reset();URL.revokeObjectURL(local.src)}
 local={...device,title:video.name,src:URL.createObjectURL(video),file:video}
 let option=picker.querySelector('[value=local]')
 if(!option){option=new Option('My movie','local');picker.add(option)}
 option.textContent='My movie'
 choose('local')
 report('file')
 play.focus()
}
$('forget').onclick=()=>{
 if(!local)return
 const url=local.src
 local=null
 file.value=''
 picker.querySelector('[value=local]')?.remove()
 choose(library[0].id)
 URL.revokeObjectURL(url)
 picker.focus()
 report('file','cancelled')
}
function clearContext(){
 resetPlaybackTrace()
 cancel()
 clearAnswer()
 setConversation()
}
$('clear-thread').onclick=()=>{clearContext();show('Context cleared. Ask a new question.');talk.focus()}
share.onchange=()=>{
 clearContext()
 show(share.checked?'Frame sharing is on for visual questions.':'Frame sharing is off.')
}
shareCaptions.onchange=()=>{
 clearContext()
 show(shareCaptions.checked?'Recent subtitles are available for dialogue questions.':'Subtitle sharing is off.')
}
$('add-captions').onclick=()=>{cancel();progressive.interrupt();film.pause();subtitleFile.value='';subtitleFile.click()}
subtitleFile.onchange=async()=>{
 const chosen=subtitleFile.files[0]
 if(!chosen||selected.id!=='local')return
 clearContext()
 resetCaptions()
 const version=captionVersion
 try{
  if(!chosen.size||chosen.size>2*1024*1024)throw Error('Subtitle size')
  const {parseCaptions}=await import('./voice-captions.js')
  const lines=parseCaptions(await chosen.text())
  if(version!==captionVersion)return
  if(!currentCut()||lines.at(-1).end>film.duration){
   show('Subtitle timing does not match this movie. Dialogue answers are paused. Use Back 10 seconds to replay.')
   return
  }
  captions=lines
  $('subtitle-options').hidden=false
  $('remove-captions').hidden=false
  $('add-captions').textContent='Replace subtitles'
  show('Subtitles ready. Enable Share recent subtitles to ask about dialogue.')
  shareCaptions.focus()
  report('captions','ready')
 }catch{
  if(version!==captionVersion)return
  show('Choose a valid SRT or VTT subtitle file up to 2 MB.')
  report('captions','error')
 }
}
$('remove-captions').onclick=()=>{
 clearContext()
 resetCaptions()
 show('Subtitles removed.')
 $('add-captions').focus()
 report('captions','cancelled')
}
for(const event of ['timeupdate','loadedmetadata','play','pause','ended','seeked','emptied','error'])film.addEventListener(event,update)
film.addEventListener('durationchange',()=>{
 if(captions.length&&(!currentCut()||captions.at(-1).end>film.duration)){
  clearContext()
  resetCaptions()
  show('Subtitle timing changed. Use Back 10 seconds to replay.')
 }
})
film.addEventListener('seeking',()=>{
 seekCount=Math.min(100,seekCount+1)
 setConversation()
 if(turn&&film.currentTime!==turn.time)cancel()
 if(answerAt!==null&&film.currentTime!==answerAt){
  clearAnswer()
  show('Moved to '+clock(film.currentTime)+'.')
 }
})
film.addEventListener('play',()=>{
 if(!film.paused&&turn)cancel()
 if(!film.paused)report('play')
})
film.addEventListener('pause',()=>{if(!turn&&!film.ended)report('pause')})
film.addEventListener('seeked',()=>report('seek'))
film.addEventListener('ended',()=>{show('End of '+label()+'.');report('ended')})
film.addEventListener('error',()=>{
 cancel()
 show('This video could not play. Press Retry or choose a different file.')
 report('media','error')
})
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)return
 progressive.interrupt()
 if(turn)cancel()
 if(progressive.enabled()&&!film.paused){
  film.pause()
  show('Paused while you were away. Press Play to continue with descriptions.')
 }
})
window.addEventListener('pagehide',()=>{
 grants.clear()
 share.checked=shareCaptions.checked=false
 progressive.reset()
 clearContext()
 if(context&&context.state!=='closed')void context.close().catch(()=>{})
})
update()
fetch('/voice/status').then(r=>r.json()).then(({microphone})=>{
 if(!microphone)$('mic-hint').textContent='Speech recognition is offline. Type a command below or use the controls.'
}).catch(()=>{})
