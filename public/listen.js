const player=document.querySelector('video')
const toggle=document.querySelector('#audio')
const notice=document.querySelector('#notice')
const back=document.querySelector('#back')
const retry=document.querySelector('#retry')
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
let described=true,holds=[],manifest,pending,limited=false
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
 toggle.setAttribute('aria-disabled',!manifest)
 back.disabled=busy
 voice.disabled=!manifest||!described
 mode.disabled=limited||voice.disabled
}
function updateControls(){
 toggle.setAttribute('aria-checked',described)
 toggle.querySelector('b').textContent=described?'on':'off'
 player.setAttribute('aria-label','By the fire, audio description '+(described?'by '+name()+', '+mode.value:'off'))
 document.querySelector('#help').textContent=limited?'Timing data unavailable. Only Standard mode is available.':explanations[mode.value]
 for(const link of document.querySelectorAll('a[data-type]')){
  const type=link.dataset.type
  link.href=track(type)
  link.download='Unspoiled-Sintel-'+mode.value+'-'+name()+'.'+type
 }
}
function switchTrack(){
 // A second keyboard change can arrive while the new file is still loading.
 // Keep the first source position and leave focus on the control.
 pending??={position:locate(player.ended?0:player.currentTime),playing:!player.paused,rate:player.playbackRate}
 const {position,playing,rate}=pending
 holds=described?manifest[selected()]:[]
 controls(true)
 updateControls()
 notice.textContent='Switching audio…'
 player.onloadedmetadata=()=>{
  player.onloadedmetadata=null
  pending=null
  player.currentTime=Math.min(translate(position),player.duration)
  player.playbackRate=rate
  controls(false)
  if(document.activeElement===retry)player.focus()
  retry.hidden=true
  notice.textContent=described?mode.selectedOptions[0].text+' description by '+name()+'.':'Original soundtrack only.'
 }
 player.src=described?track('mp4'):file('original.mp4')
 if(playing)player.play().catch(error=>{if(error.name!=='AbortError'&&!player.error)notice.textContent='Press play to resume.'})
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
 notice.textContent='Playback failed. Retry or use one of the downloads below.'
 retry.hidden=false
 controls(true)
}
retry.onclick=switchTrack
back.onclick=()=>{player.currentTime=Math.max(0,player.currentTime-5)}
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
  notice.textContent='Standard description by '+name()+'. You can switch to the original soundtrack.'
 }
 holds=manifest[selected()]
 updateControls()
 controls(false)
 player.src=track('mp4')
}
load()
