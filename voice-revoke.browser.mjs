// APP_URL=http://127.0.0.1:4317 node voice-revoke.browser.mjs
// Real voice service, real Chromium File, deterministic range requests. With
// REVOKE_MIC=1, also transcribe synthetic Kokoro input through the microphone.
// REVOKE_LIVE=1 sends the licensed sample to the local byte-range bridge.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
const require=createRequire(import.meta.url)
const {chromium,devices}=require('./evaluation/accessibility/node_modules/playwright')
const {transport}=require('./evaluation/progressive/qa-server.cjs')
const source=resolve('data/sample/original.mp4')
const url=new URL('/watch',process.env.APP_URL||'http://127.0.0.1:4317')
assert.ok(['127.0.0.1','localhost'].includes(url.hostname))
const args=[]
const microphone=process.env.REVOKE_MIC==='1'
if(microphone){
 const dir=resolve('.local/progressive/revoke')
 mkdirSync(dir,{recursive:true})
 const input=resolve(dir,'stop.wav'),output=resolve(dir,'mic.wav')
 execFileSync('python3',['-B','natural.py',input,'Please stop sending my movie.','heart'],
  {env:{...process.env,PYTHONPATH:resolve('.deps')}})
 execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',input,'-af','adelay=500,apad=pad_dur=3',
  '-ar','48000','-ac','1','-c:a','pcm_s16le',output])
 args.push('--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+output+'%noloop')
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args})
const until=async(predicate,label)=>{
 const end=Date.now()+5000
 while(!predicate() && Date.now()<end)await delay(40)
 assert.ok(predicate(),label)
}
async function verify(profile,spoken){
 const page=await browser.newPage({...devices[profile],reducedMotion:'reduce',
   permissions:spoken?['microphone']:[]})
 page.setDefaultTimeout(60000)
 const service=transport(),errors=[]
 const get=id=>page.locator('#'+id)
 let sent=0
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',request=>{if(request.url().endsWith('/progressive/data'))sent++})
 const ask=async text=>{
  const response=page.waitForResponse(r=>r.url().endsWith('/voice/turn'))
  if(text){
   await get('command').fill(text)
   await get('command').press('Enter')
  }else await get('talk').click()
  const result=await response
  await page.waitForFunction(()=>document.querySelector('#talk').dataset.phase==='idle')
  return result.json()
 }
 const start=async()=>{
  const n=service.sessions.length
  await get('describe-local').click()
  await until(()=>service.sessions.length>n&&service.sessions[n].reads===2,'No pending read')
  return service.sessions[n]
 }
 const stopped=async s=>{
  await until(()=>s.stopped===1,'Session still open')
  const bytes=sent
  s.releaseRead.resolve()
  await delay(180)
  assert.equal(sent,bytes,'sent a late block')
  assert.equal(await get('describe-local').innerText(),'Start descriptions')
  assert.ok(await get('thread').isHidden())
 }
 try{
  if(!process.env.REVOKE_LIVE)await page.route('**/transfer-policy',r=>r.fulfill({json:{uploads:true}}))
  await page.route('**/progressive/*',r=>service.handle(r))
  page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
  assert.ok((await page.goto(url.href)).ok())
  await get('spoken').uncheck()
  await get('file').setInputFiles(source)
  await page.waitForFunction(()=>document.querySelector('#film').duration===40)
  await get('share').check()
  await get('caption-file').setInputFiles({name:'clip.vtt',mimeType:'text/vtt',
   buffer:Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nStop sending my movie.\n')})
  await get('share-captions').check()
  assert.match((await ask('Start descriptions')).reply,/tap Start descriptions|uploads are disabled/i)
  assert.equal(service.sessions.length,0,'Voice granted consent')
  const first=await start()
  await get('film').evaluate(v=>{v.currentTime=8})
  await page.waitForFunction(()=>!document.querySelector('#film').seeking)
  assert.equal((await ask('Pause')).action,'pause')
  assert.equal((await ask('Do not stop sending my video')).outcome,'clarify')
  assert.equal((await ask('How do I stop descriptions?')).source,'app')
  assert.equal((await ask('Stop descriptions and tell me the ending')).outcome,'spoiler')
  // A subtitle can contain the exact withdrawal words. Only the viewer's
  // command can revoke, and doing so must discard the previous answer.
  assert.equal((await ask('What did they say?')).action,'captions')
  assert.match(await get('reply').innerText(),/Stop sending my movie/)
  assert.ok(await get('thread').isVisible())
  assert.equal(first.stopped,0)
  assert.equal((await ask('Stop descriptions')).action,'stop_descriptions')
  await stopped(first)
  assert.equal(await get('film').evaluate(v=>v.currentTime),8)
  assert.ok(await get('share').isChecked()&&await get('share-captions').isChecked())
  const second=await start()
  // Simulate an old server status taking longer than recognition. We must be
  // able to revoke the session without offering the old position as evidence.
  const holdSeek=Promise.withResolvers()
  let duringSeek=false
  await page.route('**/progressive/status',async route=>{
   if(route.request().postDataJSON().seek){duringSeek=true;await holdSeek.promise}
   return route.fallback()
  })
  await get('film').evaluate(v=>{v.currentTime=16})
  await until(()=>duringSeek,'Did not get a seek request')
  const bytesAtSeek=sent
  if(spoken)await get('spoken').check()
  const turnRequest=page.waitForRequest(r=>r.url().endsWith('/voice/turn'))
  const broadReply=ask(spoken?null:'Stop uploading my movie')
  const request=(await turnRequest).postDataJSON()
  assert.equal(request.movieSession,undefined)
  assert.equal(request.revokeSession,second.id)
  second.releaseRead.resolve()
  const broad=await broadReply
  holdSeek.resolve()
  await page.unroute('**/progressive/status')
  assert.equal(sent,bytesAtSeek,'sent a late block while processing a stop request')
  assert.equal(broad.action,'stop_descriptions')
  assert.equal(broad.stopSharing,true)
  if(spoken){
   assert.match(broad.heard,/stop sending my movie/i)
   assert.ok(broad.audio)
   console.log(profile,'synthetic mic',broad.heard,broad.trace,broad.reply)
   await get('spoken').uncheck()
  }
  await stopped(second)
  assert.ok(!(await get('share').isChecked()||await get('share-captions').isChecked()))
  // Withdrawal during an unfinished /start must not activate a late session.
  const release=service.delayStart(),n=service.sessions.length
  await get('describe-local').click()
  await until(()=>service.sessions.length===n+1,'No pending start')
  const pending=service.sessions[n]
  try{
   assert.equal((await ask('Turn off audio description')).action,'stop_descriptions')
   assert.equal(await get('describe-local').innerText(),'Start descriptions')
  }finally{release()}
  await stopped(pending)
  assert.equal(pending.reads,0,'Late start requested a movie block')
  const third=await start()
  assert.equal((await ask('Stop the movie')).action,'stop')
  await stopped(third)
  assert.ok(await get('film').evaluate(v=>v.paused&&v.currentTime===0))
  // Withhold the server's reply and verify local withdrawal happens first.
  const fourth=await start(),hold=Promise.withResolvers()
  await get('play').click()
  await page.waitForFunction(()=>!document.querySelector('#film').paused)
  await page.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true})
   document.dispatchEvent(new Event('visibilitychange'))
   delete document.hidden
   document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await get('film').evaluate(v=>v.paused),true,'lost narration in the background')
  assert.match(await get('reply').innerText(),/Paused while you were away/i)
  await page.route('**/voice/turn',async r=>{await hold.promise;await r.fulfill({status:503,json:{}})})
  await get('play').click()
  await page.waitForFunction(()=>!document.querySelector('#film').paused)
  const offline=ask('Turn off audio description')
  try{await stopped(fourth)}finally{hold.resolve()}
  await offline
  assert.match(await get('reply').innerText(),/descriptions are off/i)
  assert.equal(await get('film').evaluate(v=>v.paused),false,'Turning descriptions off should preserve playback')
  if(process.env.REVOKE_LIVE==='1'&&profile==='Desktop Edge'){
   await page.unroute('**/voice/turn')
   await page.unroute('**/progressive/*')
   await get('film').evaluate(v=>v.pause())
   const waitFor=path=>page.waitForResponse(r=>r.url().endsWith('/progressive/'+path))
   const [opening,block]=await Promise.all([waitFor('start'),waitFor('data'),get('describe-local').click()])
   assert.ok(opening.ok()&&block.ok())
   const {id,trace}=await opening.json()
   // Hold the player's normal release request to independently verify that
   // the voice endpoint shuts down the server session before acknowledging.
   const releaseStop=Promise.withResolvers()
   let intercepted=false
   await page.route('**/progressive/stop',async route=>{
    intercepted=true
    await releaseStop.promise
    await route.continue()
   })
   try{
    const result=await ask('Stop sending my movie')
    assert.equal(result.stopSharing,true)
    await until(()=>intercepted,'No client release')
    const status=await page.request.post(new URL('/progressive/status',url).href,{data:{id,time:0}})
    assert.equal(status.status(),404,'Voice endpoint left the server session alive')
    console.log(profile,'live media session closed',trace,'by voice turn',result.trace)
   }finally{releaseStop.resolve()}
  }
  assert.deepEqual(errors,[])
  console.log(profile,'revocation and pause checks passed')
 }finally{service.dispose();await page.close()}
}
try{
 await verify('Desktop Edge',microphone)
 await verify('Pixel 7',false)
}finally{await browser.close()}
