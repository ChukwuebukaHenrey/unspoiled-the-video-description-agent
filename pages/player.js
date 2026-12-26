// Static Pages player. Reuse the app's command and evidence tools, with no
// server upload, model, speech recording storage or hosted session required.
import {planTurn,consult,forgetContext} from './voice-companion.mjs'
import {library,device} from './public/voice-library.js'
import {parseCaptions,recentCaptions} from './public/voice-captions.js'
import {classifyScope} from './voice-scope.mjs'
import {readDialogue} from './voice-dialogue.mjs'
import {movie} from './media.js'
import {tracks} from './cues.js'

const $=id=>document.getElementById(id)
const video=$('film'),libraryMenu=$('library'),input=$('command'),talk=$('talk')
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
const synth=window.speechSynthesis
const timecode=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const microphone='Tap to speak. Your browser may send audio to its speech provider. You can also type.'
const ownFile='Choose movie plays a file on your device. For dialogue questions, add matching subtitles. New audio descriptions require the full app.'
const speechUnavailable='Voice input is unavailable here. Type a question or use your keyboard’s dictation key.'
let chosen=library[0],local,context,expiry,captions=[],version=0,turn,utterance,recognition,captionVersion=0
let historyTime=null,spokenText=''
function remember(next){
 clearTimeout(expiry)
 if(context&&next!==context)forgetContext(context)
 context=next
 $('thread').hidden=!context
 if(context)expiry=setTimeout(()=>remember(),600000)
}
function notify(message,spoken=false){
 $('reply').setAttribute('aria-live',spoken?'off':'polite')
 $('reply').textContent=message
}
function state(phase='idle'){
 const labels={idle:['Ready','Talk to Unspoiled'],listen:['Listening','Finish listening'],wait:['Checking','Cancel'],speak:['Speaking','Stop reply']}
 const [label,text]=labels[phase]
 $('state').textContent=label
 talk.dataset.phase=phase
 talk.querySelector('span').textContent=phase==='idle'&&!Recognition?'Type a question':text
 talk.closest('section').toggleAttribute('data-busy',phase!=='idle')
}
function cancel(){
 const r=recognition
 recognition=null
 if(turn)clearTimeout(turn.deadline)
 turn=null
 if(r)try{r.abort()}catch{}
 if(utterance){utterance=null;synth?.cancel()}
 state()
}
function clearReply(){
 spokenText=''
 $('hear').hidden=true
 $('heard').hidden=true
 $('heard').textContent=''
 historyTime=null
 notify('')
}
function rewindContext(){
 remember()
 if(historyTime!==null){
  cancel()
  clearReply()
  notify('Position changed. Ask about the scene so far.')
 }
}
function displayTime(){
 const title=video.error?'Retry':video.ended?'Replay':!video.paused?'Pause':video.currentTime>0?'Resume':'Play'
 if($('play').textContent!==title)$('play').textContent=title
 $('position').textContent=timecode(video.currentTime)+(Number.isFinite(video.duration)?' / '+timecode(video.duration):'')
}
let loading
function loadMovie(scene){
 const seq=version
 video.removeAttribute('src')
 video.load()
 video.dataset.track=scene.src
 $('jump').disabled=true
 loading=movie(scene.src).catch(()=>scene.src).then(url=>{
  if(seq===version)video.src=url
 })
}
video.addEventListener('loadedmetadata',()=>{$('jump').disabled=false})
async function start(){
 const seq=version
 if(!video.getAttribute('src'))await loading
 if(seq!==version)return
 try{
  if(video.error)video.load()
  if(video.ended)video.currentTime=0
  await video.play()
 }catch(error){
  if(error.name!=='AbortError')notify('Press Play to start the movie. Your browser may need a tap first.')
 }
}
function resetSubtitles(){
 captionVersion++
 captions=[]
 $('caption-file').value=''
 $('share-captions').checked=false
 $('remove-captions').hidden=$('subtitle-options').hidden=true
 $('add-captions').textContent='Add subtitles'
}
function choose(scene,keepTurn=false){
 if(!scene)return
 if(!keepTurn)cancel()
 video.pause()
 version++
 remember()
 clearReply()
 resetSubtitles()
 chosen=scene
 libraryMenu.value=scene.id
 $('film-name').textContent=scene.title
 $('edition').textContent=scene===local?'On this device':scene.film+' · '+scene.edition
 $('device').hidden=scene!==local
 $('jump').hidden=scene.id!=='bowl'
 video.setAttribute('aria-label',scene.title+', '+(scene.edition||'from this device'))
 if(scene===local)video.removeAttribute('poster')
 else video.poster=scene.id==='bowl'?'/adaptive-heart.jpg':'/'+scene.id+'.jpg'
 loadMovie(scene)
 displayTime()
 notify(scene.title+' is ready. Press Play or say “Play.”')
}
async function answer(text,t){
 const item=chosen.id,time=t.at
 const scope=classifyScope(text)
 const intent=planTurn(text,local?[...library,device]:library,item,scope)
 if(intent.action!=='question')return intent
 const usable=cue=>scope==='in'&&cue.start>=0&&cue.end<=time
 const enabled=chosen===local&&$('share-captions').checked
 const dialogue=(enabled?recentCaptions(captions,time):readDialogue(item)).filter(usable)
 const cues=(tracks[item]||[]).filter(usable)
 const result=await consult({question:intent.text,scope,item,time,cues,dialogue,
  context,combined:intent.combined,checkedCaptions:enabled,permitCaptions:false,
  player:{duration:video.duration,volume:video.volume,muted:video.muted,rate:video.playbackRate,
   playing:t.playing,hasLocal:!!local,spoken:$('spoken').checked,descriptions:false,share:false},
  tool:(_,fn)=>fn()})
 // Give help for the capabilities actually available on Pages.
 if(result.source==='app'){
  const help={file:ownFile,descriptions:'Library scenes include recorded narration. '+ownFile,
   privacy:'This demo keeps typed questions, movies and subtitles in your tab. Your browser may process voice commands online.',
   microphone:Recognition?microphone:speechUnavailable,share:'This demo does not upload video or analyze new frames.',
   subtitles:'Choose a movie, tap Add subtitles and open a matching SRT or VTT. Enable recent subtitles for questions.'}
  if(help[result.topic])result.reply=help[result.topic]
 }else if(chosen===local&&result.outcome==='unknown'){
  result.reply=enabled?'I can only check the most recent completed subtitles for this file.':ownFile
 }
 return {...intent,...result}
}
function say(t,message,resume){
 if(turn!==t)return
 const finish=()=>{
  if(turn!==t)return
  clearTimeout(t.deadline)
  turn=null
  utterance=null
  state()
  if(resume)void start()
 }
 const blocked=()=>{
  if(turn!==t)return
  notify(message)
  $('hear').hidden=false
  $('notice').textContent='Spoken reply unavailable. Read it here or tap Hear reply.'
  resume=false
  finish()
 }
 spokenText=message
 const aloud=$('spoken').checked&&!!synth&&!!window.SpeechSynthesisUtterance
 notify(message,aloud)
 if(!aloud){finish();return}
 clearTimeout(t.deadline)
 state('speak')
 const line=utterance=new SpeechSynthesisUtterance(message)
 line.lang='en-US'
 const english=synth.getVoices().filter(v=>/^en\b/i.test(v.lang))
 const voice=english.find(v=>/premium|enhanced|natural|samantha/i.test(v.name)&&v.localService)||english.find(v=>v.localService)
 if(voice){line.voice=voice;line.lang=voice.lang}
 line.onend=finish
 line.onerror=blocked
 t.deadline=setTimeout(()=>{if(turn===t){blocked();synth.cancel()}},25000)
 try{synth.speak(line)}catch{blocked()}
}
function seekTo(target){
 if(!Number.isFinite(video.duration))return 'Wait for the scene to load.'
 rewindContext()
 video.currentTime=Math.min(video.duration,Math.max(0,target))
 displayTime()
 return 'Moved to '+timecode(video.currentTime)+'.'
}
function begin(){
 const playing=turn?.playing??(!video.paused&&!video.ended)
 cancel()
 clearReply()
 $('notice').textContent=''
 video.pause()
 return turn={playing,at:video.currentTime,version}
}
async function ask(text,t=begin()){
 text=text.trim()
 if(!text||text.length>280){cancel();notify('Try a shorter request.');return}
 state('wait')
 try{
  const result=await answer(text,t)
  if(turn!==t||t.version!==version)return
  let resume=t.playing&&!result.stayPaused
  let message=result.reply
  switch(result.action){
   case 'question':
    historyTime=t.at
    if(result.context)remember(result.context)
    if(result.outcome==='unknown'&&chosen!==local&&!t.at)message='The scene hasn’t started yet. Press Play, then ask again.'
    break
   case 'select':{
    const item=result.id==='local'?local:library.find(s=>s.id===result.id)
    choose(item,true)
    resume=!!result.autoplay
    message=(resume?'Playing ':'Selected ')+chosen.title+'.'
    break
   }
   case 'play':resume=true;message='Playing '+chosen.title+'.';break
   case 'pause':resume=false;message='Paused at '+timecode(video.currentTime)+'.';break
   case 'stop':resume=false;seekTo(0);message='Stopped.';break
   case 'restart':resume=true;seekTo(0);message='Starting over.';break
   case 'stop_descriptions':resume=false;message='No movie data is being sent.';$('share-captions').checked=false;remember();break
   case 'seek':message=seekTo(t.at+result.seconds);break
   case 'mute':video.muted=result.muted;message=video.muted?'Movie muted.':'Movie sound on.';break
   case 'volume':{
    const next=Math.max(0,Math.min(1,video.volume+result.delta))
    video.volume=next
    if(next>0)video.muted=false
    message=Math.abs(video.volume-next)<0.01?'Volume '+Math.round(next*100)+' percent.':'Use your device’s volume buttons.'
    break
   }
   case 'picker':resume=false;$('choose').focus();message=ownFile;break
   case 'list':resume=false;libraryMenu.focus();message='Choose By the fire, The telephone, or In the meadow.';break
   case 'help':$('help').open=true;message='Try play the telephone, pause, or what just happened?';break
   case 'clear':remember();message='Context cleared.';break
   case 'cancel':message='Cancelled.';break
  }
  $('heard').hidden=false
  $('heard').textContent='You asked “'+text+'”'
  say(t,message||'Ask about the scene so far or try a playback command.',resume)
 }catch{
  if(turn===t){cancel();notify('I couldn’t check that question. Try asking what just happened.')}
 }
}
function mic(){
 if(recognition){try{recognition.stop()}catch{cancel()};return}
 if(turn){cancel();notify('Cancelled.');return}
 if(!Recognition){input.focus();notify(speechUnavailable);return}
 const t=begin()
 const fail=message=>{if(turn===t){cancel();notify(message)}}
 try{
  const r=recognition=new Recognition()
  r.lang='en-US'
  r.continuous=false
  r.interimResults=false
  state('listen')
  r.onstart=()=>{if(recognition===r)$('notice').textContent='Listening.'}
  r.onresult=e=>{
   if(recognition!==r)return
   const text=e.results[0]?.[0]?.transcript
   recognition=null
   clearTimeout(t.deadline)
   if(text)void ask(text,t)
   else fail('I didn’t catch that. Try again or type your question.')
  }
  r.onend=()=>{if(recognition===r)fail('I didn’t hear a command. Try again or type below.')}
  r.onerror=e=>{if(recognition===r)fail(e.error==='not-allowed'?'Microphone permission was denied. You can type below.':speechUnavailable)}
  t.deadline=setTimeout(()=>fail('Listening timed out. Try again or type below.'),14000)
  r.start()
 }catch{fail(speechUnavailable)}
}
$('ask').onsubmit=e=>{e.preventDefault();const text=input.value;input.value='';if(text.trim())void ask(text)}
$('talk').onclick=mic
$('hear').onclick=()=>{const text=spokenText,at=historyTime;if(!text)return;const t=begin();historyTime=at;say(t,text,t.playing)}
$('spoken').onchange=()=>{if(!$('spoken').checked&&utterance){cancel();notify(spokenText)}}
$('clear-thread').onclick=()=>{cancel();remember();clearReply();notify('Context cleared.')}
$('play').onclick=()=>{cancel();if(video.paused||video.error)void start();else video.pause()}
$('back').onclick=()=>{cancel();notify(seekTo(video.currentTime-10))}
$('forward').onclick=()=>{cancel();notify(seekTo(video.currentTime+10))}
function jump(){
 cancel()
 video.pause()
 notify(seekTo(22)+' Ask what just happened.')
}
$('jump').onclick=jump
for(const button of document.querySelectorAll('[data-query]'))button.onclick=()=>void ask(button.textContent)
libraryMenu.onchange=()=>choose(libraryMenu.value==='local'?local:library.find(s=>s.id===libraryMenu.value))
$('choose').onclick=()=>{cancel();video.pause();$('file').click()}
$('file').onchange=()=>{
 const f=$('file').files[0]
 if(!f)return
 const previous=local
 local={...device,src:URL.createObjectURL(f)}
 if(!previous)libraryMenu.add(new Option(device.title,'local'))
 choose(local)
 if(previous)URL.revokeObjectURL(previous.src)
 $('file').value=''
}
$('forget').onclick=()=>{
 const old=local
 local=null
 libraryMenu.querySelector('option[value=local]')?.remove()
 choose(library[0])
 if(old)URL.revokeObjectURL(old.src)
}
$('add-captions').onclick=()=>$('caption-file').click()
$('caption-file').onchange=async()=>{
 const f=$('caption-file').files[0]
 if(!f||chosen!==local)return
 cancel();video.pause();remember();clearReply();resetSubtitles()
 const attempt=captionVersion
 try{
  if(f.size>2097152)throw Error()
  const ready=parseCaptions(await f.text())
  if(attempt!==captionVersion)return
  captions=ready
  $('remove-captions').hidden=$('subtitle-options').hidden=false
  $('add-captions').textContent='Replace subtitles'
  notify('Subtitles loaded. Enable recent subtitles to ask about dialogue.')
 }catch{if(attempt===captionVersion)notify('Choose a readable SRT or VTT file up to 2 MiB.')}
}
$('remove-captions').onclick=()=>{cancel();remember();clearReply();resetSubtitles();notify('Subtitles removed.')}
$('share-captions').onchange=()=>{cancel();remember();clearReply();notify($('share-captions').checked?'Subtitle questions on.':'Subtitle questions off.')}
for(const event of ['pause','ended','play','timeupdate','loadedmetadata','seeked'])video.addEventListener(event,displayTime)
video.addEventListener('play',()=>{if(turn)cancel()})
video.addEventListener('seeking',()=>{
 if(recognition)cancel()
 if(historyTime===null||Math.abs(video.currentTime-historyTime)>.01)rewindContext()
})
video.addEventListener('error',()=>{cancel();displayTime();notify('This movie couldn’t play. Tap Retry or choose another scene.')})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&turn){cancel();notify('Cancelled.')}
 if(e.altKey&&e.key.toLowerCase()==='m'&&!e.repeat){e.preventDefault();mic()}
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&turn)cancel()})
window.addEventListener('pagehide',()=>{cancel();remember()})
const params=new URLSearchParams(location.search)
const scene=library.find(s=>s.id===params.get('scene'))
if(scene&&scene!==chosen)choose(scene)
else loadMovie(chosen)
if(chosen.id==='bowl'&&params.get('at')==='22'){
 if(video.readyState)jump()
 else video.addEventListener('loadedmetadata',()=>{if(chosen.id==='bowl')jump()},{once:true})
}
if(!Recognition)$('mic-hint').textContent=speechUnavailable
else $('mic-hint').textContent=microphone
if(!synth){$('spoken').checked=false;$('spoken').disabled=true}
state()
displayTime()
