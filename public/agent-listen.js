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
 const playback=section.querySelector('[data-playback]')
 const restart=section.querySelector('[data-restart]')
 const action=section.querySelector('[data-action-at]')
 const title=section.querySelector('h2').textContent
 const active=()=>streams.find(a=>!a.hidden)
 const syncPlayback=player=>{
  if(player!==active())return
  const playing=!player.paused&&!player.ended
  const canResume=player.currentTime>0&&!player.ended
  const canRestart=!player.error&&(playing||canResume)
  // Leave a focused restart button in place until the listener moves away.
  restart.hidden=!canRestart&&restart!==document.activeElement
  let label='Play from beginning'
  if(player.error)label='Retry playback'
  else if(playing)label='Pause'
  else if(canResume)label='Resume'
  if(playback.textContent===label)return
  playback.textContent=label
  playback.setAttribute('aria-label',label+', '+title)
 }
 const failed=player=>{
  if(player!==active())return
  syncPlayback(player)
  const voiceOnly=player===streams[1]
  const alternative=voiceOnly?'turn Voice only off':'turn Voice only on'
  const track=voiceOnly?'voice':'mix'
  const message='Audio unavailable. Retry playback, '+alternative+', or download the '+track+' or video below.'
  if(status.textContent!==message)status.textContent=message
 }
 for(const player of streams){
  player.addEventListener('error',()=>failed(player))
  for(const event of ['play','pause','ended','seeked','loadedmetadata','emptied']){
   player.addEventListener(event,()=>syncPlayback(player))
  }
  player.addEventListener('playing',()=>{
   if(player===active())status.textContent=''
  })
  if(player.error)failed(player)
 }
 const listen=async(player,at,play=true)=>{
  status.textContent=''
  if(player.error){
   at??=player.currentTime
   player.load()
  }
  if(at!==undefined)player.currentTime=Math.max(0,at)
  if(!play)return syncPlayback(player)
  pauseOthers(player)
  try{
   const playing=player.play()
   syncPlayback(player)
   await playing
  }catch(error){
   if(player!==active()||error.name==='AbortError'&&player.paused)return
   if(player.error)return failed(player)
   syncPlayback(player)
   status.textContent='Playback could not start. Try playing again or download the audio below.'
  }
 }
 playback.onclick=()=>{
  const player=active()
  if(!player.paused&&!player.ended&&!player.error){
   player.pause()
   syncPlayback(player)
   return
  }
  listen(player,player.ended?0:undefined)
 }
 restart.onclick=()=>listen(active(),0)
 restart.addEventListener('blur',()=>syncPlayback(active()))
 syncPlayback(active())
 playback.hidden=false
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
