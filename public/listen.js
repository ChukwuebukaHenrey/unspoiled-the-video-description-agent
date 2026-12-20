const player=document.querySelector('#film')
const play=document.querySelector('#play-film')
const toggle=document.querySelector('#audio')
const notice=document.querySelector('#notice')
const back=document.querySelector('#back')
const voice=document.querySelector('#voice')
const mode=document.querySelector('#mode')
const key='unspoiled.narrator',modeKey='unspoiled.mode'
const online=typeof embedded==='undefined'
const file=name=>online?'/sample/'+name:embedded[name]
const selected=()=>mode.value+'-'+voice.value
const track=ext=>file('modes/'+selected()+'.'+ext)
const name=()=>voice.selectedOptions[0].text
const explanations={
 adaptive:'Pauses for key actions when the dialogue leaves too little room.',
 standard:'Speaks in natural gaps only. The film never pauses.',
 extended:'Can also pause for smaller details when there is room between words.'
}
try{
 if(localStorage.getItem(key)==='michael')voice.value='michael'
 const saved=localStorage.getItem(modeKey)
 if(Object.hasOwn(explanations,saved))mode.value=saved
}catch{}
const preset=location.hash.slice(1)
if(['heart','michael'].includes(preset))voice.value=preset
if(Object.hasOwn(explanations,preset))mode.value=preset
let described=true,holds=[],manifest,pending,limited=false,sourceChange=0,playBlocked=false
// A timestamp inside a freeze refers to the same source frame all the way
// through the pause. Preserve relative progress if the new track has it too.
function locate(position){
 let offset=0
 for(const [frame,length] of holds){
  if(position<frame+offset)break
  if(position<frame+offset+length)return {frame,progress:(position-frame-offset)/length}
  offset+=length
 }
 return {frame:position-offset,progress:1}
}
function translate({frame,progress}){
 let position=frame
 for(const [at,length] of holds){
  if(at>frame)break
  position+=at===frame?length*progress:length
 }
 return position
}
function controls(busy){
 play.setAttribute('aria-disabled',busy)
 toggle.setAttribute('aria-disabled',!manifest)
 back.setAttribute('aria-disabled',busy)
 voice.disabled=!manifest||!described
 mode.disabled=limited||voice.disabled
}
function syncPlayback(){
 let label='Play from beginning'
 if(player.error)label='Retry playback'
 else if(player.ended)label='Replay film'
 else if(!player.paused)label='Pause film'
 else if(player.currentTime>0)label='Resume film'
 if(play.textContent!==label)play.textContent=label
}
function announcePlayFailure(){
 notice.textContent='Playback could not start. Use '+play.textContent+' to try again or choose a download below.'
}
function startPlayback(){
 const change=sourceChange
 player.play().catch(error=>{
  if(change!==sourceChange||error.name==='AbortError'||player.error)return
  playBlocked=true
  syncPlayback()
  if(!pending)announcePlayFailure()
 })
}
function updateControls(){
 toggle.setAttribute('aria-checked',described)
 toggle.querySelector('b').textContent=described?'on':'off'
 player.setAttribute('aria-label','By the fire, audio description '+(described?'by '+name()+', '+mode.value:'off'))
 document.querySelector('#help').textContent=!described?'Turn on audio description to choose a voice'+(limited?'.':' and mode.'):
  limited?'Timing data unavailable. Only Standard mode is available.':explanations[mode.value]
 for(const link of document.querySelectorAll('a[data-type]')){
  const type=link.dataset.type
  link.href=track(type)
  link.download='Unspoiled-Sintel-'+mode.value+'-'+name()+'.'+type
 }
}
function switchTrack(initial=false){
 // A second keyboard change can arrive while the new file is still loading.
 // Keep the first source position and leave focus on the control.
 pending??={position:locate(player.ended?0:player.currentTime),playing:!player.paused&&!player.ended,rate:player.playbackRate}
 const {position,playing,rate}=pending
 const recovering=!!player.error
 sourceChange++
 playBlocked=false
 holds=described?manifest[selected()]:[]
 controls(true)
 updateControls()
 if(!initial)notice.textContent=recovering?'Retrying playback…':'Switching audio…'
 player.onloadedmetadata=()=>{
  player.onloadedmetadata=null
  pending=null
  player.currentTime=Math.min(translate(position),player.duration)
  player.playbackRate=rate
  controls(false)
  syncPlayback()
  const audio=described?mode.selectedOptions[0].text+' description by '+name()+'.':'Original soundtrack only.'
  if(playBlocked)announcePlayFailure()
  else if(recovering)notice.textContent=(player.paused?'Film ready. ':'Playback restored. ')+audio
  else if(!initial)notice.textContent=audio
  else if(limited)notice.textContent='Film ready. '+audio+' Timing data is unavailable.'
  else notice.textContent='Film ready. You can change modes and voices while the film plays.'
 }
 player.src=described?track('mp4'):file('original.mp4')
 syncPlayback()
 if(playing)startPlayback()
}
for(const event of ['play','pause','ended','seeked','emptied'])player.addEventListener(event,syncPlayback)
player.onplaying=()=>{
 if(playBlocked)notice.textContent='Playback started.'
 // Drop the startup hint silently. A new live announcement here would mask the film.
 else if(notice.textContent==='Film ended.'||notice.textContent.startsWith('Film ready.'))notice.textContent=''
 playBlocked=false
}
player.onended=()=>{notice.textContent='Film ended.'}
play.onclick=()=>{
 if(play.getAttribute('aria-disabled')==='true')return
 if(player.error)switchTrack()
 else if(player.paused||player.ended)startPlayback()
 else player.pause()
 syncPlayback()
}
toggle.onclick=()=>{
 if(toggle.getAttribute('aria-disabled')==='true')return
 described=!described
 switchTrack()
}
voice.onchange=mode.onchange=()=>{
 try{localStorage.setItem(key,voice.value);localStorage.setItem(modeKey,mode.value)}catch{}
 switchTrack()
}
player.onerror=()=>{
 notice.textContent='Playback failed. Use Retry playback or choose a download below.'
 controls(true)
 play.setAttribute('aria-disabled','false')
 syncPlayback()
}
back.onclick=()=>{
 if(back.getAttribute('aria-disabled')==='true')return
 const position=Math.max(0,player.currentTime-5)
 player.currentTime=position
 notice.textContent=position?'Went back 5 seconds.':'Back at the beginning.'
}
async function load(){
 controls(true)
 try{
  if(online){
   const response=await fetch('/sample/modes/index.json')
   if(!response.ok)throw Error()
   manifest=await response.json()
  }else manifest=embedded.plan
  for(const m of mode.options)for(const v of voice.options){
   const plan=manifest[m.value+'-'+v.value]
   if(!Array.isArray(plan)||!plan.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite)))throw Error()
  }
 }catch{
  // Standard never pauses the film, so no timing data is needed to switch.
  limited=true
  mode.value='standard'
  manifest={'standard-heart':[],'standard-michael':[]}
 }
 switchTrack(true)
}
load()
