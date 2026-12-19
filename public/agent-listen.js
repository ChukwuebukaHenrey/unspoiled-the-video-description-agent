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
 const failed=player=>{
  if(player!==active())return
  const alternative=player===streams[0]?'turn Voice only on':'turn Voice only off'
  status.textContent='Audio unavailable. Retry a line, '+alternative+' or download the video below.'
 }
 for(const player of streams){
  player.addEventListener('error',()=>failed(player))
  if(player.error)failed(player)
 }
 const listen=async(player,at,play=true)=>{
  status.textContent=''
  if(player.error)player.load()
  player.currentTime=Math.max(0,at)
  if(!play)return
  pauseOthers(player)
  try{await player.play()}catch(error){
   if(player!==active()||error.name==='AbortError'&&player.paused)return
   if(player.error)return failed(player)
   status.textContent='Press play or download the audio below.'
  }
 }
 toggle.onclick=()=>{
  const was=active(),next=streams.find(a=>a!==was)
  const playing=!was.paused
  was.pause()
  was.hidden=true
  next.hidden=false
  next.muted=was.muted
  next.volume=was.volume
  next.playbackRate=was.playbackRate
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
