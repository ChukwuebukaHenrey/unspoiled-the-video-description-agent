// This module is a static client. The sole fetch is a fixed, signed-off sample.
import {interpret} from '../public/voice-intent.js'
import {parseCaptions,recentCaptions} from '../public/voice-captions.js'
import {classifyScope} from '../voice-scope.mjs'
import {readDialogue,answerDialogue} from '../voice-dialogue.mjs'

interface LocalMic {
  processLocally: boolean
  lang: string
  onresult: (event: {results:SpeechRecognitionResultList})=>void
  onerror: ()=>void
  onend: ()=>void
  start(): void
  abort(): void
}
type MicConstructor = { new(): LocalMic }
type Line = {start:number,end:number,text:string,speaker:string}
function element<T extends HTMLElement=HTMLElement>(id:string) {
  const node=document.getElementById(id)
  if(!node)throw Error('Missing control '+id)
  return node as T
}
const film=element<HTMLVideoElement>('film')
const field=(id:string)=>element<HTMLInputElement>(id)
const reply=element('reply'), talk=element<HTMLButtonElement>('talk')
const query=field('command'), optIn=field('share-captions'), spoken=field('spoken')
const synthesis=window.speechSynthesis
const unknown='I don’t know. Replay the last ten seconds?'
const drift='The timing doesn’t match. Answers are paused. You can still replay ten seconds.'
const example='Try “What did she say?” or “Go back ten seconds.”'
const original='f05096eaf2e5c3285571b73b96261243121b7314a6e3e8722e660f7c92349dfd'
const clock=(s:number)=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
let session=0, generation=0, revision=0
let local=false, address='', captions:Line[]=[], previous='', answer='', lastPosition=0
let recording:LocalMic|undefined
let speaking:SpeechSynthesisUtterance|undefined
let expiry:number|undefined
const available=()=>Number.isFinite(film.duration)&&film.readyState>0&&!film.error
const aligned=()=>available()&&(local ? captions.length>0&&captions.every(c=>c.end<=film.duration) : Math.abs(film.duration-40)<.05)
const abortMic=()=>{
  const mic=recording
  recording=undefined
  mic?.abort()
  talk.dataset.phase='idle'
  talk.querySelector('span')!.textContent='Talk to Unspoiled'
  element('state').textContent='Ready'
}
function stopSpeech(){
  if(speaking){speaking=undefined;synthesis.cancel()}
}
function clear(message=''){
  generation++
  abortMic()
  stopSpeech()
  window.clearTimeout(expiry)
  answer=previous=query.value=''
  element('heard').textContent=element('notice').textContent=''
  for(const id of ['heard','thread','hear','replay'])element(id).hidden=true
  reply.setAttribute('aria-live','polite')
  reply.textContent=message
}
function speak(){
  stopSpeech()
  const voice=synthesis?.getVoices().find(v=>v.localService&&/^en(?:-|$)/i.test(v.lang))
  if(!voice||!answer){
    element('notice').textContent='No local English voice is ready. Use your screen reader.'
    return false
  }
  const line=new SpeechSynthesisUtterance(answer)
  line.voice=voice
  line.lang=voice.lang
  speaking=line
  line.onend=()=>{if(speaking===line)speaking=undefined}
  line.onerror=()=>{
    if(speaking!==line)return
    speaking=undefined
    reply.setAttribute('aria-live','polite')
    element('notice').textContent='Voice unavailable. '+answer
  }
  try{synthesis.speak(line);return true}catch{speaking=undefined;return false}
}
function show(text:string, question='', replay=false){
  answer=text
  element('heard').textContent=question
  element('heard').hidden=!question
  element('hear').hidden=!synthesis
  element('replay').hidden=!replay
  element('thread').hidden=!previous
  reply.setAttribute('aria-live',spoken.checked&&speak()?'off':'polite')
  reply.textContent=text
  expiry=window.setTimeout(()=>clear(),600000)
}
function display(){
  element('position').textContent=clock(film.currentTime)+(available()?' / '+clock(film.duration):'')
  element('play').textContent=film.error?'Retry':film.ended?'Replay':!film.paused?'Pause':film.currentTime?'Resume':'Play'
}
function resetCaptions(){
  revision++
  captions=[]
  optIn.checked=false
  field('caption-file').value=''
  element('remove-captions').hidden=element('subtitle-options').hidden=true
}
function switchMovie(file?:File){
  clear()
  session++
  resetCaptions()
  local=!!file
  film.pause()
  film.removeAttribute('src')
  film.load()
  if(address)URL.revokeObjectURL(address)
  address=''
  lastPosition=0
  field('file').value=''
  element('device').hidden=!local
  element('jump').hidden=local
  const name=local?'Your movie':'By the fire'
  element('film-name').textContent=name
  element('edition').textContent=local?'On this device':'Sintel · Original audio'
  film.setAttribute('aria-label',name)
  if(file){
    address=URL.createObjectURL(file)
    film.src=address
    reply.textContent='Movie selected. Add matching subtitles to ask about dialogue.'
  }else void sample(session)
}
async function sample(id:number){
  try{
    const response=await fetch('/sample/original.mp4',{credentials:'omit',redirect:'error'})
    if(!response.ok)throw Error()
    const bytes=await response.arrayBuffer()
    const digest=await crypto.subtle.digest('SHA-256',bytes)
    if(id!==session)return
    if(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!==original)throw Error()
    address=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}))
    film.src=address
    reply.textContent='Press Play or jump to 0:22 and ask “What did she say?”'
  }catch{if(id===session)clear('The sample could not be verified. Reload the page or choose a movie.')}
}
async function start(){
  const id=generation
  if(!address){clear('Wait for the film to load.');return}
  try{await film.play()}catch{if(generation===id)clear('Press Play or choose a supported movie.')}
}
function seek(time:number){
  clear()
  if(!available()){reply.textContent='Wait for the film to load.';return}
  film.currentTime=Math.max(0,Math.min(time,film.duration))
}
function ask(raw:string){
  const text=raw.trim()
  const prior=previous, repeat=answer
  clear()
  const scope=classifyScope(text)
  if(scope==='future')return show('I won’t reveal what happens later. Replay the last ten seconds?',text,true)
  if(scope==='unsafe'||scope==='outside')return show(unknown,text,true)
  const intent=interpret(text)
  switch(intent.action){
    case 'play':return void start()
    case 'pause':film.pause();return show('Paused.')
    case 'seek':return seek(film.currentTime+(intent.seconds??0))
    case 'restart':seek(0);return void start()
    case 'stop':film.pause();return seek(0)
    case 'volume':film.volume=Math.min(1,Math.max(0,film.volume+(intent.delta??0)));return show('Volume '+Math.round(100*film.volume)+' percent.')
    case 'mute':film.muted=!!intent.muted;return show(film.muted?'Muted.':'Sound on.')
    case 'picker':return field('file').click()
    case 'list':return show('By the fire, from Sintel. Choose movie opens your own file.')
    case 'help':return show(example)
    case 'cancel':case 'clear':return show('Context cleared.')
  }
  if(/^(?:how much time is left|time left)\??$/i.test(text)&&available())return show(clock(film.duration-film.currentTime)+' remaining.')
  if(film.seeking||!available())return show('Wait for the film to settle and ask again.')
  if(local&&!optIn.checked)return show('I don’t know. Add and check matching subtitles or replay ten seconds.',text,true)
  if(!aligned())return show(drift,text,true)
  const time=film.currentTime
  let q=text
  if(prior&&/^(?:repeat that|say that again)[.?!]?$/i.test(text)){previous=prior;return show(repeat,text)}
  if(/^(?:and )?before that[.?!]?$/i.test(text)){
    if(!prior||/\babout\b|\bbefore\b/i.test(prior))return show(unknown,text,true)
    q=prior.replace(/[.?!]$/,'')+' before that'
  }else if(/^(?:pause and (?:tell me )?)?what (?:just )?happened[.?!]?$/i.test(text)){
    if(/^pause/i.test(text))film.pause()
    q='What was just said?'
  }else if(scope!=='in')return show(unknown,text,true)
  const dialogue=local?recentCaptions(captions,time):readDialogue('bowl')
  const line=answerDialogue({question:q,dialogue,time,unattributed:local})
  if(!line||!line.includes('“'))return show(unknown,text,true)
  previous=q
  show(q==='What was just said?'?'The last dialogue I can verify. '+line:line,text)
}
function listen(){
  if(recording||speaking){clear('Cancelled.');return}
  clear()
  const api=window as Window & {SpeechRecognition?:MicConstructor,webkitSpeechRecognition?:MicConstructor}
  const Mic=api.SpeechRecognition||api.webkitSpeechRecognition
  const unavailable=()=>{clear('On-device recognition unavailable. Type your question below.');query.focus()}
  if(!Mic||!('processLocally' in Mic.prototype))return unavailable()
  film.pause()
  const id=generation
  try{
    const mic=new Mic()
    mic.lang='en-US'
    mic.processLocally=true
    if(!mic.processLocally)return unavailable()
    recording=mic
    talk.dataset.phase='listen'
    talk.querySelector('span')!.textContent='Cancel listening'
    element('state').textContent='Listening'
    mic.onresult=e=>{if(generation===id&&recording===mic)ask(e.results[0][0].transcript)}
    mic.onend=mic.onerror=()=>{if(generation===id&&recording===mic)unavailable()}
    expiry=window.setTimeout(()=>{if(recording===mic)unavailable()},10000)
    mic.start()
  }catch{unavailable()}
}
field('file').onchange=()=>{
  const file=field('file').files?.[0]
  if(file)switchMovie(file)
}
field('caption-file').onchange=async()=>{
  const file=field('caption-file').files?.[0]
  if(!file||!local)return
  clear()
  resetCaptions()
  const rev=revision
  try{
    if(file.size>2097152)throw Error()
    const lines=parseCaptions(await file.text())
    if(rev!==revision)return
    captions=lines
    if(!aligned())throw Error()
    element('remove-captions').hidden=element('subtitle-options').hidden=false
    reply.textContent='Check that the subtitles match this cut before enabling answers.'
  }catch{if(rev===revision){resetCaptions();clear('Invalid or mismatched subtitles. Answers paused. Use a matching SRT or VTT file up to 2 MiB.')}}
}
optIn.onchange=()=>clear(optIn.checked?'Subtitle questions enabled.':'Subtitle answers paused. The movie can keep playing.')
element('remove-captions').onclick=()=>{resetCaptions();clear('Subtitles removed.')}
element('choose').onclick=()=>field('file').click()
element('forget').onclick=()=>{switchMovie();element('choose').focus()}
element('add-captions').onclick=()=>field('caption-file').click()
element('play').onclick=()=>film.paused?void start():film.pause()
element('back').onclick=()=>seek(film.currentTime-10)
element('forward').onclick=()=>seek(film.currentTime+10)
element('jump').onclick=()=>seek(22)
element('replay').onclick=()=>{seek(film.currentTime-10);void start();element('play').focus()}
element('hear').onclick=()=>{if(!film.seeking)speak()}
element('clear-thread').onclick=()=>{clear('Context cleared.');query.focus()}
element('ask').onsubmit=e=>{e.preventDefault();ask(query.value)}
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-query]'))button.onclick=()=>ask(button.innerText)
spoken.checked=false
spoken.onchange=()=>{stopSpeech();reply.setAttribute('aria-live','polite')}
talk.onclick=listen
document.onkeydown=e=>{
  if(e.key==='Escape')clear('Cancelled.')
  if(e.altKey&&e.key.toLowerCase()==='m'&&!e.repeat){e.preventDefault();listen()}
}
film.onseeking=()=>clear('Position changed. Ask about the scene so far.')
film.onseeked=()=>{lastPosition=film.currentTime;display()}
film.ontimeupdate=()=>{
  if(film.currentTime<lastPosition)clear()
  lastPosition=film.currentTime
  display()
}
film.ondurationchange=()=>{
  if(available()&&(!local||optIn.checked)&&!aligned()){optIn.checked=false;clear(drift)}
  display()
}
film.onplay=()=>{if(recording)clear();display()}
film.onpause=film.onended=display
film.onerror=()=>{clear('This movie could not play. Choose another file.');display()}
film.onloadedmetadata=()=>{
  display()
  const at=Number(new URLSearchParams(location.search).get('at'))
  if(session===1&&Number.isFinite(at)&&at>0)seek(at)
}
window.addEventListener('pagehide',()=>{clear();resetCaptions()})
switchMovie()
