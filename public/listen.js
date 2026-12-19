const player=document.querySelector('video')
const toggle=document.querySelector('#audio')
const notice=document.querySelector('#notice')
const back=document.querySelector('#back')
const voice=document.querySelector('#voice')
const key='unspoiled.narrator'
const file=name=>typeof embedded==='undefined'?'/sample/'+name:embedded[name]
const heart={mp4:'described.mp4',m4a:'narrated.m4a',vtt:'descriptions.vtt'}
const track=ext=>file(voice.value==='michael'?'michael.'+ext:heart[ext])
const name=()=>voice.selectedOptions[0].text
// Portable copies can run without local storage or network access.
try{if(localStorage.getItem(key)==='michael')voice.value='michael'}catch{}
const preset=location.hash.slice(1)
if(['heart','michael'].includes(preset))voice.value=preset
let described=true
function updateControls(){
 const label=described?'on':'off'
 toggle.setAttribute('aria-checked',described)
 toggle.querySelector('b').textContent=label
 player.setAttribute('aria-label','By the fire, audio description '+(described?'by '+name():'off'))
 voice.disabled=!described
 for(const link of document.querySelectorAll('a[data-type]')){
  const type=link.dataset.type
  link.href=track(type)
  link.download='Unspoiled-Sintel-'+name()+'.'+type
 }
}
function switchTrack(){
 const position=player.ended?0:player.currentTime
 const playing=!player.paused
 const rate=player.playbackRate
 toggle.setAttribute('aria-disabled','true')
 back.disabled=true
 updateControls()
 notice.textContent='Switching audio…'
 player.onloadedmetadata=()=>{
  player.onloadedmetadata=null
  player.currentTime=Math.min(position,player.duration)
  player.playbackRate=rate
  toggle.removeAttribute('aria-disabled')
  back.disabled=false
  notice.textContent=described?'Audio description on. Voice by '+name()+'.':'Original soundtrack only.'
 }
 player.src=described?track('mp4'):file('original.mp4')
 if(playing)player.play().catch(()=>{if(!player.error)notice.textContent='Press play to resume.'})
}
toggle.onclick=()=>{
 if(toggle.getAttribute('aria-disabled')==='true')return
 described=!described
 switchTrack()
}
voice.onchange=()=>{
 try{localStorage.setItem(key,voice.value)}catch{}
 switchTrack()
}
player.onerror=()=>{
 notice.textContent='Playback failed. Try one of the downloads below.'
 toggle.removeAttribute('aria-disabled')
 back.disabled=false
}
back.onclick=()=>{player.currentTime=Math.max(0,player.currentTime-5)}
updateControls()
player.src=track('mp4')
