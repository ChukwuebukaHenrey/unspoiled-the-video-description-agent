// node pages/smoke.cjs [HTTPS origin] — use only with this project.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path')
const {chromium}=require('../evaluation/accessibility/node_modules/playwright')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const dir=path.resolve(__dirname,'../.local/pages-out')
const screenshots=path.resolve(__dirname,'../.local/pages-qa')
fs.mkdirSync(screenshots,{recursive:true})
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',jpg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2',json:'application/json',mp4:'video/mp4',m4a:'audio/mp4',vtt:'text/vtt'}
function local(req,res){
 const u=new URL(req.url,'http://localhost')
 const route=u.pathname==='/'?'index.html':u.pathname.slice(1)
 const name=path.resolve(dir,route+(route.includes('.')?'':'.html'))
 if(!name.startsWith(dir+'/')||!fs.existsSync(name)||!fs.statSync(name).isFile()){res.writeHead(404);return res.end()}
 const size=fs.statSync(name).size
 const part=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'')
 const start=part?Number(part[1]):0,end=part&&part[2]?Math.min(size-1,Number(part[2])):size-1
 if(start>=size){res.writeHead(416);return res.end()}
 const headers={'Content-Type':types[name.split('.').pop()]||'application/octet-stream','Content-Length':end-start+1,'Accept-Ranges':'bytes'}
 if(part)headers['Content-Range']='bytes '+start+'-'+end+'/'+size
 res.writeHead(part?206:200,headers)
 fs.createReadStream(name,{start,end}).pipe(res)
}
async function test(browser,origin,live){
 const errors=[]
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
 p.setDefaultTimeout(live?30000:7000)
 p.on('pageerror',e=>errors.push(e.message))
 p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
 p.on('request',r=>{if(r.method()!=='GET'&&r.method()!=='HEAD')errors.push('Unexpected '+r.method()+' '+r.url())})
 const shot=async name=>{
  await p.evaluate(()=>document.fonts.ready)
  const diff=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
  assert(diff<=1,name+' overflow '+diff)
  await p.screenshot({path:path.join(screenshots,(live?'live-':'')+name+'.png')})
 }
 const open=async route=>{
  const r=await p.goto(origin+route,{waitUntil:'domcontentloaded'})
  assert.equal(r.status(),200)
  assert.equal(await p.locator('meta[property="og:image"]').count(),1)
 }
 const media=async()=>{await p.waitForFunction(()=>document.getElementById('film')?.readyState>=1&&!document.getElementById('film').seeking)}
 const ask=async(text,expect)=>{
  await p.fill('#command',text)
  await p.press('#command','Enter')
  await p.waitForFunction(()=>document.getElementById('talk').dataset.phase==='idle'&&document.getElementById('heard').hidden===false)
  const answer=await p.textContent('#reply')
  console.log(text,answer)
  assert.match(answer,expect)
 }
 try{
  await open('/')
  await p.waitForSelector('.hero a.action')
  await shot('home')
  await p.click('.hero a.action')
  await p.waitForURL(origin+'/watch')
  await media()
  await p.waitForSelector('#talk[data-phase="idle"]')
  await shot('watch')
  await p.uncheck('#spoken')
  await p.click('#play')
  await p.waitForFunction(()=>document.querySelector('#film').currentTime>0.25)
  await p.click('#play')
  await p.click('#jump')
  await media()
  await ask('What did he give her?',/offers.*bowl/i)
  await ask('Why?',/why|hasn.t|doesn.t|unknown/i)
  await ask('What did he warn her about traveling?',/traveling alone/)
  await ask('What happens next?',/won.t reveal|up to this point/i)
  await p.click('#back')
  await media()
  await ask('What just happened?',/crouches/i)
  await p.click('#forward')
  await media()
  await ask('What just happened?',/offers.*bowl/i)
  await shot('handoff')
  await ask('Play the telephone',/telephone/i)
  await p.waitForFunction(()=>document.querySelector('#film').currentTime>.1)
  await ask('Pause',/Paused/)
  await p.selectOption('#library','meadow')
  await media()
  await ask('What movie am I watching?',/meadow|bunny/i)
  await ask('What is the weather today?',/movie|player/i)
  await p.setInputFiles('#file',path.join(dir,'sample/modes/adaptive-heart.mp4'))
  await media()
  await p.setInputFiles('#caption-file',{name:'demo.vtt',mimeType:'text/vtt',buffer:Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nA safe line.\n\n00:00:18.000 --> 00:00:20.000\nA later line.\n')})
  await p.check('#share-captions')
  await p.click('#forward');await media()
  await ask('What did she say?',/safe line/i)
  await ask('What did she say about the safe line?',/can’t identify.*safe line/i)
  await ask('What did she say about the train?',/only check|don’t have/i)
  await p.click('#forget')
  await media()
  await open('/watch?at=22')
  await p.waitForFunction(()=>Math.abs(document.querySelector('#film').currentTime-22)<.1)
  await media()
  await p.uncheck('#spoken')
  await p.locator('[data-query]').first().click()
  assert.match(await p.textContent('#reply'),/offers.*bowl/)
  await open('/listen')
  await media()
  await shot('listen')
  await p.click('#play-film')
  await p.waitForFunction(()=>document.querySelector('#film').currentTime>.1)
  await p.click('#audio')
  await p.waitForFunction(()=>document.querySelector('#film').dataset.track.endsWith('/original.mp4')&&document.querySelector('#film').currentTime>.1)
  await p.click('#audio')
  await media()
  for(const mode of ['extended','standard','adaptive']){
   for(const voice of ['michael','heart']){
    await p.selectOption('#mode',mode)
    await p.selectOption('#voice',voice)
    await p.waitForFunction(name=>document.querySelector('#film').dataset.track.endsWith(name)&&document.querySelector('#film').readyState>=1,mode+'-'+voice+'.mp4')
   }
  }
  await open('/agent-listen')
  await shot('agent')
  await p.locator('[data-playback]').first().click()
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>a.currentTime>0))
  await p.locator('[role=switch]').first().click()
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>a.currentTime>0&&!a.hidden&&a.dataset.track.endsWith('-voice.m4a')))
  for(const width of [320,768,1366]){
   await p.setViewportSize({width,height:840})
   await open('/')
   await shot('home'+width)
   await open('/watch')
   await media()
   await shot('watch'+width)
  }
  assert.deepEqual(errors,[])
  console.log('Passed playback, six voice/mode combinations, context, local file, rewind, refusal, and responsive layout checks.')
 }finally{if(errors.length)console.error('Errors',errors.slice(0,8));await p.close()}
}
;(async()=>{
 let server,browser
 try{
  let origin=process.argv[2]
  if(!origin){
   server=http.createServer(local).listen(0,'127.0.0.1')
   await once(server,'listening')
   origin='http://127.0.0.1:'+server.address().port
  }else assert.match(origin,/^https:\/\/([a-z0-9-]+\.)?unspoiled-1sg\.pages\.dev$/)
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  await test(browser,origin,!server)
 }finally{await browser?.close();server?.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
