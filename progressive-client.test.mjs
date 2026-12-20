import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {initProgressive} from './public/progressive.js'

test('local descriptions have an explicit keyboard action, privacy notice and live status', () => {
  const page = readFileSync(new URL('./public/watch.html', import.meta.url), 'utf8')
  const local = page.slice(page.indexOf('<div id="device" hidden>'), page.indexOf('<section class="assistant"'))
  assert.match(local, /<button[^>]*id="describe-local"[^>]*aria-describedby="[^"]*description-privacy[^"]*"[^>]*>Start descriptions<\/button>/)
  assert.match(local, /id="description-status"[^>]*role="status"/)
  assert.match(local, /id="description-privacy"[^>]*>.*workspace/i)
  assert.match(local, /id="description-privacy"[^>]*>.*video and audio.*on demand.*entire file.*Kaggle/i)
  assert.match(local, /<progress[^>]*aria-label="[^"]+"/)
  assert.match(local, /<label[^>]*>\s*<input[^>]*id="wait-descriptions"[^>]*type="checkbox"[^>]*>\s*Wait for descriptions\s*<\/label>/)
  assert.doesNotMatch(local, /<input[^>]*id="wait-descriptions"[^>]*checked/)
  assert.match(local, /id="description-wait"[^>]*>.*CPU/i)
  assert.match(local, /<button[^>]*id="description-resume"[^>]*hidden[^>]*>Play now<\/button>/)
  assert.match(local, /<button[^>]*id="description-stay"[^>]*hidden[^>]*>Stay paused<\/button>/)
  assert.doesNotMatch(local, /No automatic narration is added/)
})

const session = 'a'.repeat(32)
const emptyPlayback = Object.freeze({finished:0,interrupted:0,waits:0})
const movie = {size: 9_000_000_000, name: 'private-title.mp4', type:'video/mp4'}
const line = (start = 4, id = 'b'.repeat(16)) => ({
  id, start, end:start + 1, text:'A person waves.', audio:'UklGRgAAAABXQVZF'
})
const ready = (lines=[], through=24) => ({
  state:'ready', from:0, through, duration:70, windows:3, skips:1, lines
})
const settle = () => new Promise(resolve => setImmediate(resolve))
const fire = (node, name) => node.dispatchEvent(new Event(name))

function setup(t, {file=movie,playing=false,respond,open,decode}={}) {
  const film = Object.assign(new EventTarget(), {
    currentTime:0,duration:70,paused:!playing,muted:false,volume:1,readyState:4,playbackRate:1,
    videoWidth:1920, videoHeight:1080, currentSrc:'blob:mock', src:'blob:mock',
    pause(){this.paused=true;fire(this,'pause')},
    play(){this.paused=false;fire(this,'play');fire(this,'playing')}
  })
  const button = Object.assign(new EventTarget(), {toggleAttribute(){}})
  const wait = Object.assign(new EventTarget(), {checked:false,focus(){}})
  const playNow=Object.assign(new EventTarget(),{hidden:true})
  const stay=Object.assign(new EventTarget(),{hidden:true})
  const status = {}, coverage={}, progress={parentElement:{}}
  const requests = [], sources = [], transfers = [], toggles=[]
  const audio = Object.assign(new EventTarget(),{
    state:'running', currentTime:2, destination:{}, close(){this.state='closed'},
    async resume(){this.state='running';fire(this,'statechange')},
    decodeAudioData:decode??(async()=>({duration:1})),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource(){
      const node={playbackRate:{},connect(){},disconnect(){},stop(){this.stopped=true},
        start(...args){this.args=args;sources.push(this)}}
      return node
    }
  })
  const controller=initProgressive({
    film,button,status,progress,coverage,wait,playNow,stay,getFile:()=>file,createContext:()=>audio,
    busy:()=>false, beforeToggle:()=>toggles.push('clear'), resume:async()=>{film.play();return true},
    serveMovie:async(f,id,signal)=>{ transfers.push({f,id,signal}) },
    request:async(url, init)=>{
      const body = JSON.parse(init.body)
      requests.push({url,body,signal:init.signal})
      if (url==='/progressive/start') return open ? open() : Response.json({id:session})
      if (url==='/progressive/status') return respond ? respond(body) : Response.json(ready())
      assert.equal(url,'/progressive/stop')
      return Response.json({})
    }
  })
  t.after(()=>controller.reset())
  const click = async()=>{fire(button,'click');await settle()}
  const waiting = value=>{wait.checked=value;fire(wait,'change')}
  return {film,status,button,progress,coverage,requests,transfers,controller,sources,click,toggles,waiting,playNow,stay,audio}
}

test('explicit consent sends only file size and time, with no autoplay for a paused film', async t=>{
  const h=setup(t)
  assert.equal(h.requests.length,0)
  await h.click()
  assert.deepEqual(h.requests[0].body,{size:movie.size,duration:70,time:0})
  assert.deepEqual(h.requests[1].body.playback,emptyPlayback)
  assert.equal(h.transfers[0].id,session)
  assert.equal(h.film.paused,true)
  assert.match(h.button.textContent,/Stop descriptions/i)
  await h.click()
  assert.equal(h.transfers[0].signal.aborted,true)
  assert.deepEqual(h.requests.at(-1).body,{id:session,playback:emptyPlayback})
  assert.equal(h.requests.at(-1).url,'/progressive/stop')
  assert.match(h.button.textContent,/Start descriptions/i)
  assert.doesNotMatch(JSON.stringify(h.requests),/private-title/)
  assert.equal(h.toggles.length,2, 'clear stale answers and abort the previous voice turn on each consent change')
})

test('unsupported formats do not start a transfer or interfere with the movie', async t=>{
  const h=setup(t,{file:{size:800,type:'video/webm',name:'clip.webm'},playing:true})
  await h.click()
  assert.match(h.status.textContent,/MP4/)
  assert.equal(h.film.paused,false)
  assert.equal(h.requests.length,0)
})

test('warmup resumes only when there is coverage and the viewer has not asked to pause',async t=>{
  const pending=Promise.withResolvers()
  const h=setup(t,{playing:true,respond:()=>pending.promise})
  await h.click()
  assert.equal(h.film.paused,true)
  h.controller.interrupt()
  pending.resolve(Response.json(ready()))
  await settle()
  assert.equal(h.film.paused,true)
  const auto=setup(t,{playing:true})
  await auto.click()
  assert.equal(auto.film.paused,false)
  const slow=setup(t,{playing:true,respond:()=>Response.json(ready([],4))})
  await slow.click()
  assert.equal(slow.film.paused,true)
  assert.match(slow.status.textContent,/play/i)
  assert.match(slow.status.textContent,/resume/i)
  slow.film.play()
  assert.equal(slow.film.paused,false)
})

test('descriptions are timed to movie playback, never doubled and interrupted on pause and seek',async t=>{
  const h=setup(t,{respond:()=>Response.json(ready([line(),line(4.1,'d'.repeat(16))]))})
  await h.click()
  assert.equal(h.sources.length,0)
  h.film.play()
  assert.equal(h.sources.length,0)
  h.film.currentTime=4
  fire(h.film,'timeupdate')
  fire(h.film,'timeupdate')
  assert.equal(h.sources.length,1)
  h.film.currentTime=4.2
  h.film.pause()
  assert.equal(h.sources[0].stopped,true)
  h.film.play()
  assert.equal(h.sources.length,2)
  assert.ok(Math.abs(h.sources[1].args[1]-.2)<.001)
  h.film.currentTime=30
  fire(h.film,'seeking')
  assert.equal(h.sources[1].stopped,true)
  fire(h.film,'seeked')
  await settle()
  assert.equal(h.requests.at(-1).body.seek,true)
  assert.equal(h.requests.at(-1).body.time,30)
  assert.deepEqual(h.requests.at(-1).body.known,[])
  assert.equal(h.sources.length,2)
})

test('late, overlapping, muted or stale audio cannot escape into the current movie',async t=>{
  const late=setup(t,{respond:()=>Response.json(ready([line(4)]))})
  late.film.currentTime=4.4
  await late.click()
  late.film.play()
  assert.equal(late.sources.length,0)
  const muted=setup(t,{respond:()=>Response.json(ready([line(4)]))})
  await muted.click()
  muted.film.muted=true
  muted.film.currentTime=4
  muted.film.play()
  assert.equal(muted.sources.length,0)
  const pending=Promise.withResolvers()
  const stale=setup(t,{playing:true,respond:()=>pending.promise})
  await stale.click()
  stale.controller.reset()
  pending.resolve(Response.json(ready([line(0)])))
  await settle()
  assert.equal(stale.film.paused,true)
  assert.equal(stale.sources.length,0)
  assert.equal(stale.transfers[0].signal.aborted,true)
})

test('server expiry stops transfers and returns focusable retry controls',async t=>{
  const h=setup(t,{respond:()=>Response.json({error:'Expired'},{status:404})})
  await h.click()
  assert.equal(h.transfers[0].signal.aborted,true)
  assert.match(h.status.textContent,/expired/i)
  assert.match(h.button.textContent,/Start descriptions/i)
  assert.equal(h.film.paused,true)
})

test('unreadable metadata and beyond-limit media leave playback untouched',async t=>{
  for (const fields of [{videoWidth:0},{duration:NaN},{duration:86401},{videoWidth:7680},{videoHeight:4320}]) {
    const h=setup(t,{playing:true})
    Object.assign(h.film,fields)
    await h.click()
    assert.equal(h.film.paused,false)
    assert.equal(h.requests.length,0)
    assert.equal(h.toggles.length,0)
    assert.match(h.status.textContent,/wait|4K/i)
  }
})

test('cancelling a pending start releases its late ID without starting the read loop',async t=>{
  const pending=Promise.withResolvers()
  const h=setup(t,{open:()=>pending.promise,playing:true})
  await h.click()
  await h.click()
  pending.resolve(Response.json({id:session}))
  await settle()
  assert.deepEqual(h.requests.map(r=>r.url),['/progressive/start','/progressive/stop'])
  assert.deepEqual(h.requests.at(-1).body,{id:session,playback:emptyPlayback})
  assert.equal(h.transfers.length,0)
  assert.equal(h.film.paused,true)
})

test('near the end, a shorter probed stream can complete warmup without going beyond its duration',async t=>{
  const h=setup(t,{playing:true,respond:()=>Response.json({
    ...ready([],69.9),duration:69.9,state:'ended',windows:3,skips:5,late:1
  })})
  h.film.currentTime=66
  await h.click()
  assert.equal(h.film.paused,false)
  assert.equal(h.progress.value,h.progress.max)
  assert.match(h.status.textContent,/no safe description/i)
  assert.doesNotMatch(h.coverage.textContent,/5 of 3/)
  assert.match(h.coverage.textContent,/1 late/)
})

test('wait for a cue at the current position to decode before automatic playback',async t=>{
  const audio=Promise.withResolvers()
  const h=setup(t,{playing:true,decode:()=>audio.promise,respond:()=>Response.json(ready([line(0)]))})
  await h.click()
  assert.equal(h.film.paused,true)
  audio.resolve({duration:2})
  await settle()
  assert.equal(h.film.paused,false)
  assert.equal(h.sources.length,1)
  assert.equal(h.sources[0].args[2],1, 'the original speech gap caps the audio duration')
})

test('stale audio decoding never restarts playback after a cancellation',async t=>{
  const audio=Promise.withResolvers()
  const h=setup(t,{playing:true,decode:()=>audio.promise,respond:()=>Response.json(ready([line(0)]))})
  await h.click()
  await h.click()
  audio.resolve({duration:1})
  await settle()
  assert.equal(h.film.paused,true)
  assert.equal(h.sources.length,0)
})

test('transient status errors retry automatically without recreating the session',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let attempts=0
  const h=setup(t,{respond:()=>attempts++===0?new Response('',{status:503}):Response.json(ready([line()]))})
  await h.click()
  assert.match(h.status.textContent,/retrying/i)
  t.mock.timers.tick(1000)
  await settle()
  assert.match(h.status.textContent,/descriptions ready/i)
  assert.equal(h.transfers.length,1)
  assert.equal(h.requests.filter(r=>r.url.endsWith('/status')).length,2)
})

test('questions can use a movie session only while it is current and the seek has been acknowledged',async t=>{
  const seek=Promise.withResolvers()
  const h=setup(t,{respond:body=>body.seek?seek.promise:Response.json(ready())})
  assert.equal(h.controller.session(),undefined)
  assert.equal(h.controller.enabled(),false)
  await h.click()
  assert.equal(h.controller.session(),session)
  assert.equal(h.controller.enabled(),true)
  h.film.seeking=true
  assert.equal(h.controller.session(),undefined)
  assert.equal(h.controller.enabled(),true)
  fire(h.film,'seeking')
  h.film.seeking=false
  fire(h.film,'seeked')
  assert.equal(h.controller.session(),undefined)
  seek.resolve(Response.json(ready()))
  await settle()
  assert.equal(h.controller.session(),session)
  await h.click()
  assert.equal(h.controller.session(),undefined)
  assert.equal(h.controller.enabled(),false)
})

test('session identifier is included only with local questions sent directly to the app',()=>{
  const client=readFileSync(new URL('./public/watch.js',import.meta.url),'utf8')
  assert.match(client,/const movieSession=own.*progressive\.session\(\)/)
  assert.match(client,/post\('\/voice\/turn'.*movieSession/)
  assert.doesNotMatch(client,/const follow=.*movieSession/)
  assert.match(client,/fetch\(path,\{method:'POST',redirect:'error'/)
})

test('optional waiting stops exactly at coverage and restarts only with a fresh lead',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let through=20
  const h=setup(t,{playing:true,respond:()=>Response.json(ready([],through))})
  h.waiting(true)
  assert.equal(h.requests.length,0)
  await h.click()
  assert.equal(h.film.paused,false)
  assert.deepEqual(h.requests.at(-1).body.playback,emptyPlayback,'initial requested preparation is not a playback stall')
  h.film.currentTime=19.8
  fire(h.film,'timeupdate')
  assert.equal(h.film.paused,false)
  h.film.currentTime=20
  t.mock.timers.tick(250)
  assert.equal(h.film.paused,true)
  assert.equal(h.stay.hidden,false)
  assert.match(h.status.textContent,/waiting for descriptions/i)
  through=35
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.film.paused,true)
  assert.deepEqual(h.requests.at(-1).body.playback,{finished:0,interrupted:0,waits:1})
  through=36
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.film.paused,false)
  assert.equal(h.stay.hidden,true)
  await h.click()
  assert.deepEqual(h.requests.at(-1).body.playback,{finished:0,interrupted:0,waits:1})
})

test('a 25 ms media clock overrun does not require a third refill window',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let through=16
  const h=setup(t,{playing:true,respond:()=>Response.json(ready([],through))})
  h.waiting(true)
  await h.click()
  h.film.currentTime=16.025466
  fire(h.film,'timeupdate')
  assert.ok(h.film.paused)
  through=24
  t.mock.timers.tick(1000)
  await settle()
  assert.ok(h.film.paused)
  through=32
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.film.paused,false)
  assert.equal(h.requests.at(-1).body.playback.waits,1)
})

test('waiting during startup covers manual Play but unchecking offers a deliberate way out',async t=>{
  const pending=Promise.withResolvers()
  const h=setup(t,{respond:()=>pending.promise})
  h.waiting(true)
  await h.click()
  h.film.play()
  assert.equal(h.film.paused,true)
  assert.match(h.status.textContent,/waiting for descriptions/i)
  h.waiting(false)
  assert.equal(h.film.paused,true)
  assert.equal(h.playNow.hidden,false)
  assert.match(h.status.textContent,/Play now/i)
  pending.resolve(Response.json(ready()))
  await settle()
  assert.equal(h.film.paused,true)
  fire(h.playNow,'click')
  await settle()
  assert.equal(h.film.paused,false)
  assert.equal(h.playNow.hidden,true)
})

test('Stay paused, explicit pause, seeking, a voice turn and Stop override a pending automatic restart',async t=>{
  for (const interrupt of ['stay','pause','seek','voice','stop']) {
    const pending=Promise.withResolvers()
    const h=setup(t,{playing:true,respond:()=>pending.promise})
    h.waiting(true)
    await h.click()
    assert.match(h.status.textContent,/waiting for descriptions/i)
    if(interrupt==='stay')fire(h.stay,'click')
    if(interrupt==='pause')fire(h.film,'pause')
    if(interrupt==='seek'){fire(h.film,'seeking');fire(h.film,'seeked')}
    if(interrupt==='voice')h.controller.interrupt()
    if(interrupt==='stop')await h.click()
    pending.resolve(Response.json(ready()))
    await settle()
    assert.equal(h.film.paused,true,interrupt)
    assert.equal(h.stay.hidden,true,interrupt)
  }
})

test('default playback keeps moving beyond coverage and opting in midway waits until the last short section',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let through=65
  const h=setup(t,{playing:true,respond:()=>Response.json(ready([],through))})
  await h.click()
  h.film.currentTime=66
  fire(h.film,'timeupdate')
  assert.equal(h.film.paused,false)
  h.waiting(true)
  assert.equal(h.film.paused,true)
  through=70
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.film.paused,false)
  h.film.currentTime=69.999
  fire(h.film,'timeupdate')
  assert.equal(h.film.paused,false)
})

test('first Play in waiting mode buffers the full lead even with part of the opening ready',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let through=8
  const h=setup(t,{respond:()=>Response.json(ready([],through))})
  h.waiting(true)
  await h.click()
  h.film.play()
  assert.equal(h.film.paused,true)
  through=16
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.film.paused,false)
  h.film.currentTime=3
  fire(h.film,'timeupdate')
  assert.equal(h.film.paused,false,'a moving film should not continuously pause at every 16-second mark')
})

test('a suspended audio clock stops scheduled speech and never replays an unheard line late',async t=>{
  const h=setup(t,{playing:true,respond:()=>Response.json(ready([line(),line(7,'e'.repeat(16))]))})
  h.film.currentTime=3.95
  await h.click()
  assert.equal(h.sources.length,1)
  h.audio.state='suspended'
  fire(h.audio,'statechange')
  assert.equal(h.sources[0].stopped,true)
  assert.match(h.status.textContent,/Restore audio/)
  assert.equal(h.film.paused,false)
  h.film.currentTime=4.3
  await h.audio.resume()
  assert.equal(h.sources.length,1,'restore must not start halfway into a missed line')
  h.film.currentTime=6.95
  fire(h.film,'timeupdate')
  assert.equal(h.sources.length,2)
  h.audio.state='interrupted'
  fire(h.film,'timeupdate')
  assert.equal(h.sources[1].stopped,true,'check the clock even if the browser delays statechange')
})

test('waiting mode pauses on lost audio, preserves a recovery control and never auto-plays on recovery',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const h=setup(t,{playing:true,respond:()=>Response.json(ready([line()]))})
  h.waiting(true)
  await h.click()
  h.audio.state='interrupted'
  fire(h.audio,'statechange')
  assert.equal(h.film.paused,true)
  assert.equal(h.playNow.hidden,false)
  assert.equal(h.playNow.textContent,'Restore audio')
  t.mock.timers.tick(1000)
  await settle()
  assert.match(h.status.textContent,/Restore audio/)
  assert.equal(h.film.paused,true)
  const resume=h.audio.resume
  h.audio.resume=async()=>{throw Error('Permission denied')}
  fire(h.playNow,'click')
  await settle()
  assert.match(h.status.textContent,/blocked/i)
  h.audio.resume=resume
  fire(h.playNow,'click')
  await settle()
  assert.equal(h.audio.state,'running')
  assert.equal(h.playNow.hidden,true)
  assert.equal(h.film.paused,true)
  assert.match(h.status.textContent,/Play/)
  h.controller.reset()
  h.audio.state='interrupted'
  fire(h.audio,'statechange')
  assert.equal(h.playNow.hidden,true)
  assert.match(h.status.textContent,/off/i)
})

test('an ended track shorter than the browser movie cannot stall playback in its final seconds',async t=>{
  const h=setup(t,{playing:true,respond:()=>Response.json({
    state:'ended',duration:71.2,from:72,through:72,windows:0,lines:[]
  })})
  h.film.duration=72.5
  h.film.currentTime=72
  h.waiting(true)
  await h.click()
  assert.equal(h.film.paused,false)
  assert.equal(h.stay.hidden,true)
  assert.match(h.status.textContent,/original audio/i)
  assert.equal(h.progress.max,h.progress.value)
})

test('report only completed sources and real interruptions, including final abort, without transcript or cue timing',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const lines=[line(4),line(6,'c'.repeat(16)),line(8,'d'.repeat(16))]
  const h=setup(t,{respond:()=>Response.json(ready(lines))})
  await h.click()
  h.film.currentTime=4
  h.film.play()
  assert.deepEqual(h.requests.at(-1).body.playback,emptyPlayback,'decode and scheduling do not prove that audio ended')
  const finish=h.sources[0].onended
  h.film.currentTime=5
  finish()
  finish()
  h.film.currentTime=6
  fire(h.film,'timeupdate')
  const interrupted=h.sources[1].onended
  h.film.pause()
  fire(h.film,'pause')
  h.film.currentTime=6.2
  h.film.play()
  interrupted()
  h.film.currentTime=7
  h.sources[2].onended()
  t.mock.timers.tick(1000)
  await settle()
  const snapshot=h.requests.at(-1).body.playback
  assert.deepEqual(snapshot,{finished:2,interrupted:1,waits:0})
  h.film.currentTime=7.95
  fire(h.film,'timeupdate')
  const stale=h.sources[3].onended
  await h.click()
  stale()
  assert.deepEqual(h.requests.at(-1).body,{id:session,playback:{finished:2,interrupted:2,waits:0}})
  assert.deepEqual(snapshot,{finished:2,interrupted:1,waits:0})
  assert.doesNotMatch(JSON.stringify(h.requests),/private-title|person waves|UklG/)
  await h.click()
  assert.deepEqual(h.requests.at(-1).body.playback,emptyPlayback,'statistics belong to one consent session')
})

test('a failed final analysis is distinguishable from an uneventful scene',async t=>{
 const h=setup(t,{respond:()=>Response.json({...ready([],70),state:'ended',failures:1,lastFailed:true})})
 await h.click()
 assert.match(h.status.textContent,/could not check|unavailable|failed/i)
 assert.doesNotMatch(h.status.textContent,/no safe description/i)
})

test('a late older seek cannot strand the player ahead of the latest position',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const older=Promise.withResolvers()
  let reads=0
  const h=setup(t,{respond:body=>{
    if (body.time===56) return older.promise
    if (body.time!==10) return Response.json(ready())
    if (++reads===1) return Response.json({...ready([],8),from:8,state:'processing'})
    if (reads===2) return Response.json({...ready([line(60)],64),from:56})
    return Response.json({...ready([line(14)],32),from:8})
  }})
  h.waiting(true)
  await h.click()
  for(const target of [56,10]){
    h.film.currentTime=target
    fire(h.film,'seeking')
    fire(h.film,'seeked')
    await settle()
  }
  older.resolve(Response.json({...ready([line(60)],64),from:56}))
  await settle()
  h.film.play()
  assert.equal(h.film.paused,true)
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.controller.session(),undefined)
  assert.match(h.status.textContent,/position|retry/i)
  assert.equal(h.sources.length,0)
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.requests.at(-1).body.seek,true)
  assert.equal(h.requests.at(-1).body.time,10)
  assert.deepEqual(h.requests.at(-1).body.known,[])
  assert.equal(h.controller.session(),session)
  assert.equal(h.film.paused,false)
})

test('a seek landing behind the target is retried without resetting a slow but correctly aligned window',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let reads=0
  const h=setup(t,{respond:body=>{
    if (body.time!==43) return Response.json(ready())
    if (++reads===1) return Response.json({...ready([],32),from:8})
    if (reads<=4) return Response.json({...ready([],40),from:40,state:'processing'})
    return Response.json({...ready([],64),from:40})
  }})
  await h.click()
  h.film.currentTime=43
  fire(h.film,'seeking')
  fire(h.film,'seeked')
  await settle()
  assert.equal(h.controller.session(),undefined)
  for(let i=0;i<4;i++){
    t.mock.timers.tick(1000)
    await settle()
    if(i<3){
      assert.equal(h.controller.session(),undefined)
      assert.equal(h.controller.sessionForRevocation(),session)
    }
  }
  assert.deepEqual(h.requests.filter(r=>r.body.time===43).map(r=>!!r.body.seek),[true,true,false,false,false])
  assert.equal(h.controller.session(),session)
  assert.equal(h.film.paused,true)
})

test('a regressing server range after acknowledgement withholds evidence and requests a repair',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let read=0
  const h=setup(t,{respond:body=>{
    if(body.time===0)return Response.json(ready())
    if(++read===2)return Response.json({...ready([],16),from:8})
    return Response.json({...ready([line(47)],64),from:40})
  }})
  await h.click()
  h.film.currentTime=43
  fire(h.film,'seeking')
  fire(h.film,'seeked')
  await settle()
  assert.equal(h.controller.session(),session)
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.controller.session(),undefined)
  h.film.currentTime=47
  h.film.play()
  assert.equal(h.sources.length,0,'discard previously queued cues during a range conflict')
  t.mock.timers.tick(1000)
  await settle()
  assert.equal(h.requests.at(-1).body.seek,true)
  assert.equal(h.controller.session(),session)
})

test('persistent stale ranges stop with an accessible error instead of waiting forever',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const h=setup(t,{playing:true,respond:()=>Response.json({...ready([],64),from:56})})
  h.waiting(true)
  await h.click()
  for(let i=0;i<5;i++){
    t.mock.timers.tick(1000)
    await settle()
  }
  assert.equal(h.controller.enabled(),false)
  assert.equal(h.transfers[0].signal.aborted,true)
  assert.match(h.status.textContent,/position.*stopped/i)
  assert.equal(h.film.paused,true)
  assert.equal(h.requests.at(-1).url,'/progressive/stop')
})

test('revocation can target a seek in flight while scene evidence remains withheld',async t=>{
  const pending=Promise.withResolvers()
  const h=setup(t,{respond:body=>body.seek?pending.promise:Response.json(ready())})
  assert.equal(h.controller.sessionForRevocation(),undefined)
  await h.click()
  h.film.currentTime=12
  h.film.seeking=true
  fire(h.film,'seeking')
  assert.equal(h.controller.session(),undefined)
  assert.equal(h.controller.sessionForRevocation(),session)
  h.film.seeking=false
  fire(h.film,'seeked')
  assert.equal(h.controller.session(),undefined)
  assert.equal(h.controller.sessionForRevocation(),session)
  h.controller.reset()
  assert.equal(h.controller.sessionForRevocation(),undefined)
  assert.equal(h.transfers[0].signal.aborted,true)
  pending.resolve(Response.json(ready([line(14)])))
  await settle()
  assert.equal(h.requests.at(-1).url,'/progressive/stop')
  assert.equal(h.sources.length,0)
})

test('revoking before the ID arrives stops only that start even after a fresh opt-in',async t=>{
  const pending=Promise.withResolvers()
  let first=true
  const next='c'.repeat(32)
  const h=setup(t,{open:()=>{
    if(first){first=false;return pending.promise}
    return Response.json({id:next})
  }})
  await h.click()
  assert.equal(h.controller.enabled(),true)
  assert.equal(h.controller.sessionForRevocation(),undefined)
  h.controller.reset()
  await h.click()
  pending.resolve(Response.json({id:session}))
  await settle()
  assert.equal(h.controller.sessionForRevocation(),next)
  assert.deepEqual(h.transfers.map(r=>r.id),[next])
  assert.deepEqual(h.requests.filter(r=>r.url.endsWith('/stop')).map(r=>r.body.id),[session])
})
