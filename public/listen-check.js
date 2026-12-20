const players=document.querySelectorAll('audio')
for(const player of players){
 const card=player.closest('article')
 const title=player.getAttribute('aria-label')
 const button=card.querySelector('button')
 const status=card.querySelector('[role=status]')
 const download=card.querySelector('a[download]')
 // Use the embedded media offline too. Do not duplicate the data URL in the file.
 download.href=player.src
 function sync(){
  const verb=player.error?'Retry':player.ended?'Replay':!player.paused?'Pause':player.currentTime>0?'Resume':'Play'
  if(button.textContent!==verb+' '+title)button.textContent=verb+' '+title
 }
 function failed(){
  sync()
  const message=title+' could not play. Try again or download the recording.'
  if(status.textContent!==message)status.textContent=message
  download.hidden=false
 }
 button.addEventListener('click',async()=>{
  if(!player.paused&&!player.error&&!player.ended)return player.pause()
  if(player.error)player.load()
  try{await player.play()}catch(error){
   if(error.name!=='AbortError')failed()
  }
 })
 player.addEventListener('play',()=>{
  if(player.paused)return
  for(const other of players)if(other!==player&&!other.paused)other.pause()
  sync()
 })
 player.addEventListener('playing',()=>{
  if(status.textContent)status.textContent=''
  if(document.activeElement!==download)download.hidden=true
 })
 for(const event of ['pause','ended','seeked','emptied','loadedmetadata'])player.addEventListener(event,sync)
 player.addEventListener('error',failed)
 if(player.error)failed()
 else sync()
 button.hidden=false
}
