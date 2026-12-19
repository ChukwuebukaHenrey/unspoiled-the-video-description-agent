const player=document.querySelector('video')
const toggle=document.querySelector('#audio')
const notice=document.querySelector('#notice')
const back=document.querySelector('#back')
let described=true
toggle.onclick=()=>{
 if(toggle.getAttribute('aria-disabled')==='true')return
 const position=player.ended?0:player.currentTime
 const playing=!player.paused
 const rate=player.playbackRate
 toggle.setAttribute('aria-disabled','true')
 back.disabled=true
 described=!described
 const label=described?'on':'off'
 toggle.setAttribute('aria-checked',described)
 toggle.querySelector('b').textContent=label
 player.setAttribute('aria-label','By the fire, audio description '+label)
 notice.textContent='Switching audio…'
 player.onloadedmetadata=()=>{
  player.currentTime=Math.min(position,player.duration)
  player.playbackRate=rate
  toggle.removeAttribute('aria-disabled')
  back.disabled=false
  notice.textContent=described?'Audio description on.':'Original soundtrack only.'
 }
 player.src=described?'/sample/described.mp4':'/sample/original.mp4'
 if(playing)player.play().catch(()=>{if(!player.error)notice.textContent='Press play to resume.'})
}
player.onerror=()=>{
 notice.textContent='Playback failed. Try one of the downloads below.'
 toggle.removeAttribute('aria-disabled')
 back.disabled=false
}
back.onclick=()=>{player.currentTime=Math.max(0,player.currentTime-5)}
