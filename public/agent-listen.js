const tracks=[...document.querySelectorAll('audio')]
const pauseOthers=player=>{
 for(const other of tracks)if(player!==other&&!other.paused)other.pause()
}
for(const player of tracks)player.addEventListener('play',()=>{
 if(!player.paused)pauseOthers(player)
})
for(const section of document.querySelectorAll('section')){
 const streams=[...section.querySelectorAll('audio')]
 const status=section.querySelector('[role=status]')
 const toggle=section.querySelector('[role=switch]')
 const start=section.querySelector('[data-first]')
 const action=section.querySelector('[data-action-at]')
 const active=()=>streams.find(a=>!a.hidden)
 const listen=async(player,at,play=true)=>{
  status.textContent=''
  player.currentTime=Math.max(0,at)
  if(!play)return
  pauseOthers(player)
  try{await player.play()}catch(error){
   if(error.name==='AbortError'&&player.paused)return
   status.textContent='Press play or download the audio below.'
  }
 }
 toggle.onclick=()=>{
  const was=active(),next=streams.find(a=>a!==was)
  const playing=!was.paused
  was.pause()
  was.hidden=true
  next.hidden=false
  toggle.setAttribute('aria-checked',String(next===streams[1]))
  toggle.querySelector('b').textContent=next===streams[1]?'On':'Off'
  listen(next,was.ended?0:was.currentTime,playing)
 }
 start.onclick=()=>listen(active(),Number(start.dataset.first)-.2)
 if(action)action.onclick=()=>listen(active(),Number(action.dataset.actionAt)-.25)
 for(const cue of section.querySelectorAll('[data-time]')){
  cue.onclick=()=>listen(active(),Number(cue.dataset.time)-.2)
 }
}
