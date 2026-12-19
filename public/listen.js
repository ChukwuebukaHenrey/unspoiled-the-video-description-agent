const player=document.querySelector('video')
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
let described=true,holds=[],manifest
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
 toggle.setAttribute('aria-disabled',busy)
 back.disabled=busy
 mode.disabled=voice.disabled=busy||!described
}
function updateControls(){
 toggle.setAttribute('aria-checked',described)
 toggle.querySelector('b').textContent=described?'on':'off'
 player.setAttribute('aria-label','By the fire, audio description '+(described?'by '+name()+', '+mode.value:'off'))
 document.querySelector('#help').textContent=explanations[mode.value]
 for(const link of document.querySelectorAll('a[data-type]')){
  const type=link.dataset.type
  link.href=track(type)
  link.download='Unspoiled-Sintel-'+mode.value+'-'+name()+'.'+type
 }
}
function switchTrack(){
 const position=locate(player.ended?0:player.currentTime)
 const playing=!player.paused
 const rate=player.playbackRate
 holds=described?manifest[selected()]:[]
 controls(true)
 updateControls()
 notice.textContent='Switching audio…'
 player.onloadedmetadata=()=>{
  player.onloadedmetadata=null
  player.currentTime=Math.min(translate(position),player.duration)
  player.playbackRate=rate
  controls(false)
  notice.textContent=described?mode.selectedOptions[0].text+' description by '+name()+'.':'Original soundtrack only.'
 }
 player.src=described?track('mp4'):file('original.mp4')
 if(playing)player.play().catch(()=>{if(!player.error)notice.textContent='Press play to resume.'})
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
 notice.textContent='Playback failed. Try one of the downloads below.'
 controls(!manifest)
}
back.onclick=()=>{player.currentTime=Math.max(0,player.currentTime-5)}
async function load(){
 controls(true)
 try{
  manifest=online?await (await fetch('/sample/modes/index.json')).json():embedded.plan
  if(!Array.isArray(manifest[selected()]))throw Error()
  holds=manifest[selected()]
  updateControls()
  controls(false)
  player.src=track('mp4')
 }catch{
  notice.textContent='Description modes unavailable. Playing the original clip.'
  toggle.setAttribute('aria-checked',false)
  toggle.querySelector('b').textContent='off'
  player.src=file('original.mp4')
 }
}
load()
