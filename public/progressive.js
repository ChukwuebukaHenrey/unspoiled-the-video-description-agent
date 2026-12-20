import {serveMovie as sendRanges} from './movie-source.js'

const lead = 16
const windowSeconds = 8 // Server seeks begin at the start of the containing analysis window.
const count = (playback,event) => { playback[event]=Math.min(1_000_000,playback[event]+1) }
const sessionKey = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
const clock = seconds => {
 const n = Math.floor(seconds)
 return Math.floor(n/60) + ':' + String(n%60).padStart(2,'0')
}

// Session-scoped decoded speech only. A status reply may arrive long after
// the actor has moved on. Never start a new line late or cross its gap.
function createTrack(film, context, playback, allowed, onError) {
 const gain = context.createGain()
 gain.connect(context.destination)
 const cues = new Map()
 let timer, current, generation = 0

 function silence() {
  clearTimeout(timer)
  const source = current
  current = null
  if (source) {
   source.onended = null
   source.stop()
   count(playback,'interrupted')
   source.disconnect()
  }
 }
 function clear() {
  generation++
  silence()
  cues.clear()
 }
 function loseClock() {
  // Web Audio can freeze while the film keeps advancing. A queued source
  // would otherwise restart at its old time, potentially over dialogue.
  silence()
  for (const cue of cues.values()) cue.started=false
 }
 function advance() {
  clearTimeout(timer)
  if (context.state!=='running') return loseClock()
  if (!allowed() || film.paused || film.ended || film.seeking || film.readyState < 2 ||
      film.muted || !film.volume || !(film.playbackRate > 0)) return silence()
  gain.gain.value = film.volume
  if (current) return
  const time = film.currentTime
  const rate = film.playbackRate
  const cue = [...cues.values()].filter(c => c.buffer && !c.done && time < c.end &&
   (time <= c.start || c.started)).sort((a,b) => a.start-b.start)[0]
  if (!cue) return
  const wait = Math.max(0, (cue.start - time) / rate)
  if (wait > .12) {
   timer = setTimeout(advance, (wait-.08)*1000)
   return
  }
  // Only a line interrupted by a pause can resume part way through.
  const offset = Math.max(0, time-cue.start)
  const length = Math.min(cue.buffer.duration, cue.end-cue.start) - offset
  if (!(length > 0)) { cue.done=true; return }
  try {
   const source = context.createBufferSource()
   source.buffer = cue.buffer
   source.playbackRate.value = rate
   source.connect(gain)
   source.onended = () => {
    if (current !== source) return
    current = null
    count(playback,'finished')
    source.disconnect()
    cue.done = true
    advance()
   }
   source.start(context.currentTime+wait, offset, length)
   current = source
   cue.started = true
  } catch { onError() }
 }
 async function add(line) {
  const {id,start,end,audio} = line || {}
  if (typeof id !== 'string' || !/^[a-f0-9]{16}$/.test(id) || cues.has(id) || cues.size>=64 ||
    !Number.isFinite(start) || !Number.isFinite(end) || start < film.currentTime ||
    start < 0 || end <= start || end > film.duration || end-start > 30 ||
    typeof audio !== 'string' || audio.length > 2_000_000 ||
    [...cues.values()].some(c => c.start < end && c.end > start)) return
  const epoch = generation
  const cue = {start,end}
  cues.set(id,cue)
  try {
   const bytes = Uint8Array.from(atob(audio), x => x.charCodeAt(0))
   const buffer = await context.decodeAudioData(bytes.buffer)
   if (generation !== epoch || !cues.has(id)) return
   cue.buffer = buffer
   advance()
  } catch { if (generation === epoch) onError() }
 }
 return {
  advance,silence,loseClock,clear,add,
  known() {
   for (const [id,c] of cues) {
    if (c.end<=film.currentTime || !c.started && c.start<film.currentTime) cues.delete(id)
   }
   return [...cues.keys()].slice(-64)
  }
 }
}

export function initProgressive({
 film,button,status,progress,coverage,wait,playNow,stay,getFile,busy,beforeToggle,resume,
 serveMovie=sendRanges,request=fetch,createContext=()=>new (window.AudioContext || window.webkitAudioContext)()
}) {
 let active
 function announce(message) {
  if (status.textContent !== message) status.textContent = message
 }
 function post(path, payload, signal) {
  return request('/progressive/'+path,{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
   signal,keepalive:path==='stop'})
 }
 function release(id,playback) {
  if (sessionKey(id)) void post('stop',{id,playback}).catch(()=>{})
 }
 function reset(message='Descriptions are off.') {
  const session = active
  active = null
  if (session) {
   clearTimeout(session.timer)
   clearTimeout(session.edge)
   session.controller.abort()
   session.poll?.abort()
   session.track?.clear()
   try { void session.context?.close()?.catch(()=>{}) } catch {}
   release(session.id,session.playback)
  }
  button.textContent='Start descriptions'
  button.toggleAttribute('data-active',false)
  progress.parentElement.hidden=true
  progress.value=0
  coverage.textContent=''
  syncControls()
  announce(message)
 }
 function current(s) { return s===active && getFile()===s.file }
 function fail(s, detail) {
  if (active===s) reset(detail+' Descriptions stopped. You can still play the movie.')
 }
 function interrupt() {
  if (!active) return
  active.auto=false
  active.offerPlay=false
  clearTimeout(active.edge)
  active.track?.silence()
  syncControls()
 }
 function syncControls() {
  stay.hidden=!(active?.auto && wait.checked && film.paused)
  playNow.hidden=!(active?.audioBlocked || active?.offerPlay && !wait.checked && film.paused)
  playNow.textContent=active?.audioBlocked?'Restore audio':'Play now'
 }
 function audioState(s) {
  if (!current(s)) return
  if (s.context.state==='closed') return fail(s,'Description audio closed.')
  if (s.context.state==='running') {
   if (!s.audioBlocked) return
   s.audioBlocked=false
   syncControls()
   announce(film.paused?'Description audio restored. Press Play when ready.':'Description audio restored.')
   advance()
   return
  }
  s.audioBlocked=true
  interrupt()
  s.track.loseClock()
  if (wait.checked && !film.paused) film.pause()
  announce('Description audio was interrupted. Choose Restore audio to reconnect.')
 }
 function warming(s) {
  syncControls()
  if (s.audioBlocked) return
  if (s.offerPlay) announce('Waiting is off. Press Play now to continue.')
  else if (wait.checked) announce(s.auto
   ? 'Waiting for descriptions. Playback will resume when 16 seconds or the remaining movie are checked.'
   : 'Preparing descriptions. Press Play to start when ready.')
  else announce(s.auto
   ? 'Paused to check up to 16 seconds ahead. The movie will resume automatically. Press Play to watch now.'
   : 'Preparing descriptions. Press Play any time. Slow analysis can leave gaps.')
 }
 // timeupdate can be several frames late. Schedule the pause against the
 // movie clock, then always check the playhead again before pausing.
 function guard(s) {
  clearTimeout(s.edge)
  if (!current(s) || !wait.checked || film.paused || film.ended ||
      film.seeking || s.stalled || busy() || !(film.playbackRate>0)) return
  if (s.audioBlocked) return film.pause()
  if (s.complete) return
  const remaining = (s.through-film.currentTime)/film.playbackRate
  if (!s.buffering && remaining > .01) {
   s.edge=setTimeout(()=>guard(s),remaining*1000)
   return
  }
  if (remaining<=.01) count(s.playback,'waits')
  s.auto=true
  s.buffering=true
  s.ownPause=true
  film.pause()
  s.track?.silence()
  warming(s)
 }
 function advance() {
  if (!active) return
  if (active.track && (active.context.state!=='running')!==!!active.audioBlocked) return audioState(active)
  guard(active)
  active?.track?.advance()
 }
 function acceptRange(s,{from,through,duration,state},at) {
  // Aborting an older fetch does not guarantee that its seek was never
  // applied. A valid range cannot jump ahead, or roll back without a seek.
  const target=state==='ended' && duration>0 && Math.abs(duration-film.duration)<=2
   ? Math.min(at,duration) : at
  const aligned=Math.floor(target/windowSeconds)*windowSeconds
  const stale=!Number.isFinite(from) || !Number.isFinite(through) || from<0 ||
   through<from || through>film.duration+.5 || from>at+.05 ||
   (!s.seek && (from+.05<s.from || through+.05<s.through)) ||
   (s.seek && through+.05<target && Math.abs(from-aligned)>.05)
  if (stale) {
   s.seek=true
   s.complete=false
   s.through=0
   s.track.clear()
   progress.value=0
   coverage.textContent=''
   if (++s.rangeRetries>=4) fail(s,'Could not match the movie position. Try again.')
   else {
    guard(s)
    announce('Rechecking the movie position. Retrying descriptions.')
   }
   return false
  }
  // Keep polling an aligned, slow first window instead of restarting the
  // model each second. Withhold its evidence until it reaches our target.
  if (s.seek) s.evidenceAt=target
  if (s.evidenceAt!==undefined && through>=s.evidenceAt) s.evidenceAt=undefined
  s.from=from
  s.seek=false
  s.rangeRetries=0
  return true
 }
 async function update(s,result,valid) {
  const {from,through,windows,skips,late,lines} = result
  // The movie's audio and video streams can end at slightly different times.
  const duration = Number.isFinite(result.duration) && result.duration>0 && Math.abs(result.duration-film.duration)<=2
   ? Math.min(result.duration,film.duration) : film.duration
  const checked = Number.isFinite(through) && Number.isFinite(from) && from>=0 &&
   through>=from && from<=film.currentTime+.05 && through<=duration+.5
  if (checked && Array.isArray(lines)) {
   const audio = lines.slice(0,64).filter(line=>line && line.start>=from && line.end<=through)
   // In particular, don't resume past a cue at the current position before it decodes.
   await Promise.all(audio.map(line=>s.track.add(line)))
   if (!valid()) return
  }
  const time = film.currentTime
  const tail = result.state==='ended' && duration<film.duration && time>=duration &&
   Number.isFinite(through) && through>=duration
  const until = checked ? Math.min(through,duration) : time
  const ahead = until-time
  s.through=result.state!=='probing' && checked ? until : 0
  s.complete=tail || s.through>0 && s.through>=duration-.01
  // A timer can pause a frame past the section edge. Two new windows
  // then look a few milliseconds short. Relax only the refill threshold,
  // never the observation time or the end of a spoken line.
  const refillSlack=s.auto && s.buffering && s.playback.waits>0 ? .05 : 0
  const done = s.complete || s.through-time>=lead-refillSlack
  if (done) s.buffering=false
  guard(s)
  progress.max=Math.max(.01, duration-(checked?from:time))
  progress.value=tail ? progress.max : checked ? until-from : 0
  coverage.textContent=tail ? 'Description track ends at '+clock(duration) : checked
   ? 'Checked '+clock(from)+' to '+clock(until)+' · '+Math.round(Math.abs(ahead))+' seconds '+(ahead<0?'behind':'ahead')
   : 'Checking from '+clock(time)
  if (Number.isInteger(windows)) coverage.textContent+=' · '+windows+' sections checked'
  if (Number.isInteger(result.noGap) && result.noGap>0) coverage.textContent+=' · '+result.noGap+' without a speech gap'
  if (Number.isInteger(skips) && skips>0) coverage.textContent+=' · '+skips+' skipped'
  if (Number.isInteger(result.failures) && result.failures>0) coverage.textContent+=' · '+result.failures+' failed'
  if (Number.isInteger(late) && late>0) coverage.textContent+=' · '+late+' late'
  if (s.audioBlocked) return
  const available=s.track.known().length>0
  if (tail) announce('The description track has ended. The movie finishes with its original audio.')
  else if (result.lastFailed) announce('The model could not check the last section. You can continue with the original audio.')
  else if (!done && film.paused) warming(s)
  else if (result.state==='probing') announce('Checking the movie.')
  else if (!film.paused && ahead<=0) announce('Experimental descriptions are behind playback. Late lines are skipped. Pause to let analysis catch up.')
  else if (!done) announce('Checking ahead. If analysis falls behind, some descriptions may be skipped.')
  else if (!available) announce('Checked ahead. No safe description is ready for this part.')
  else announce('Descriptions ready. They play in gaps in the movie audio.')
  if (done && s.auto && current(s) && !busy() && film.paused && !film.seeking && !film.ended) {
   s.auto=false
   syncControls()
   void resume().then(ok=>{
    if (current(s) && !ok) announce('Press Play to start the movie.')
   })
  }
 }
 async function poll(s) {
  if (!current(s) || !s.id || film.seeking || !Number.isFinite(film.currentTime)) return
  clearTimeout(s.timer)
  const pending = new AbortController()
  s.poll=pending
  const timeout=setTimeout(()=>pending.abort(),15000)
  const valid=()=>current(s) && pending===s.poll
  try {
   const time=film.currentTime
   const response = await post('status',{id:s.id,time,playing:!film.paused,playback:s.playback,
    ...(s.seek?{seek:true}:{}),known:s.track.known()},pending.signal)
   if (!valid()) return
   if (response.status===404) return fail(s,'Session expired.')
   if ([429,503].includes(response.status)) throw Error()
   const result = await response.json()
   if (!valid()) return
   if (!response.ok || result.state==='error') return fail(s,result.error || 'Analysis failed.')
   if (!acceptRange(s,result,time)) return
   s.failures=0
   await update(s,result,valid)
  } catch {
   if (!valid()) return
   if (++s.failures>=4) return fail(s,'Could not reconnect.')
   announce('Analysis interrupted. Retrying. You can press Play.')
  } finally {
   clearTimeout(timeout)
   if (valid()) s.timer=setTimeout(()=>poll(s),1000)
  }
 }
 async function start() {
  const file=getFile()
  if (!file) return
  if (!(/\.(?:mp4|mov)$/i.test(file.name) || /^(video\/mp4|video\/quicktime)$/i.test(file.type))) {
   return announce('Choose an MP4 or MOV for descriptions.')
  }
  if (film.error || !Number.isFinite(film.duration) || film.duration<=0 || !film.videoWidth) {
   return announce('Wait for the movie to load, then try again.')
  }
  if (film.duration>86400 || Math.max(film.videoWidth,film.videoHeight)>4096 || Math.min(film.videoWidth,film.videoHeight)>2160) {
   return announce('Descriptions support movies up to 4K and 24 hours.')
  }
  if (film.ended) return announce('Move back into the movie, then try again.')
  beforeToggle()
  const s={file,controller:new AbortController(),auto:!film.paused,ownPause:!film.paused,
   buffering:wait.checked,through:0,from:0,rangeRetries:0,failures:0,playback:{finished:0,interrupted:0,waits:0}}
  active=s
  film.pause()
  button.textContent='Stop descriptions'
  button.toggleAttribute('data-active',true)
  progress.parentElement.hidden=false
  warming(s)
  try {
   s.context=createContext()
   if (s.context.state!=='running') await s.context.resume()
   if (!current(s)) return
   if (s.context.state!=='running') return fail(s,'Enable browser audio and try again.')
   s.track=createTrack(film,s.context,s.playback,()=>current(s)&&!busy()&&!s.stalled,
    ()=>fail(s,'Description audio could not play.'))
   s.context.addEventListener?.('statechange',()=>audioState(s),{signal:s.controller.signal})
   // Let a metadata-only start finish even on cancellation. Its newly-issued
   // session must be closed and must never receive a read or a movie byte.
   const response=await post('start',{size:file.size,duration:film.duration,time:film.currentTime},AbortSignal.timeout(20000))
   const result=await response.json()
   if (!current(s)) { release(result?.id,s.playback); return }
   if (!response.ok || !sessionKey(result?.id)) {
    return fail(s,[429,503].includes(response.status)?'The service is busy. Try again shortly.':result?.error||'Could not start.')
   }
   s.id=result.id
   void serveMovie(file,s.id,s.controller.signal).catch(()=>fail(s,'The connection to your movie was lost.'))
   void poll(s)
  } catch { fail(s,'Could not start descriptions. Try again.') }
 }
 button.addEventListener('click',()=>{
  if (!active) return void start()
  beforeToggle()
  reset()
 })
 wait.addEventListener('change',()=>{
  const s=active
  if (!s) return
  s.offerPlay=!wait.checked && s.auto && film.paused
  if (!wait.checked) s.buffering=false
  if (s.offerPlay) s.auto=false
  guard(s)
  if (film.paused) warming(s)
  else syncControls()
 })
 stay.addEventListener('click',()=>{
  if (!active?.auto || !wait.checked) return
  interrupt()
  announce('Paused. Press Play when you’re ready.')
  wait.focus()
 })
 playNow.addEventListener('click',async()=>{
  if (active?.audioBlocked) {
   const s=active
   wait.focus()
   try {
    await s.context.resume()
    audioState(s)
   } catch {
    if (current(s) && s.audioBlocked) announce('Audio is still blocked. Try Restore audio or Stop descriptions.')
   }
   return
  }
  if (!active?.offerPlay || wait.checked || busy()) return
  active.offerPlay=false
  syncControls()
  wait.focus()
  void resume()
 })
 film.addEventListener('seeking',()=>{
  const s=active
  if (!s) return
  interrupt()
  s.through=0
  s.complete=false
  s.buffering=false
  if (wait.checked && !film.paused) film.pause()
  s.seek=true
  s.rangeRetries=0
  s.poll?.abort()
  s.poll=null
  clearTimeout(s.timer)
  s.track?.clear()
  progress.value=0
  coverage.textContent=''
  announce('Checking the new position.')
 })
 film.addEventListener('seeked',()=>{if (active) void poll(active)})
 film.addEventListener('play',()=>{
  if (!active) return
  active.auto=false
  active.offerPlay=false
  syncControls()
 })
 film.addEventListener('waiting',()=>{if(active){active.stalled=true;active.track?.silence()}})
 film.addEventListener('playing',()=>{if(active){active.stalled=false;advance()}})
 film.addEventListener('pause',()=>{
  if (!active) return
  clearTimeout(active.edge)
  if (!active.ownPause) active.auto=false
  active.ownPause=false
  active.track?.silence()
  syncControls()
 })
 film.addEventListener('ratechange',()=>{active?.track?.silence();advance()})
 for (const event of ['timeupdate','volumechange']) film.addEventListener(event,advance)
 film.addEventListener('error',()=>{if(active) reset('Playback failed. Descriptions stopped.')})
 film.addEventListener('ended',()=>{if(active) reset('Movie finished. Descriptions stopped.')})
 function enabled() {
  return !!active && current(active)
 }
 function session() {
  if (enabled() && !active.seek && active.evidenceAt===undefined && !film.seeking) return active.id
 }
 function sessionForRevocation() {
  if (enabled()) return active.id
 }
 return {reset,interrupt,session,sessionForRevocation,enabled}
}
