// @ts-check
// Run against a default-closed, self-hosted instance. No real media POSTs,
// capture or GPU use. Upload-enabled browser responses below are fixtures.
const assert=require('node:assert/strict')
const {resolve}=require('node:path')
const {chromium,devices}=require('playwright')
const origin=new URL(process.env.APP_URL||'http://127.0.0.1:4317').origin
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))
const source=resolve(__dirname,'../../data/sample/original.mp4')

/** @param {import('playwright').Page} page @param {boolean} mobile */
async function verify(page,mobile){
 page.setDefaultTimeout(8000)
 /** @type {string[]} */
 const dialogs=[]
 /** @type {string[]} */
 const writes=[]
 /** @type {string[]} */
 const errors=[]
 let consent=false
 page.on('pageerror',error=>errors.push(error.message))
 page.on('dialog',d=>{
  dialogs.push(d.message())
  return consent&&d.message().startsWith('Send typed commands')?d.accept():d.dismiss()
 })
 await page.route('**/*',route=>{
  const req=route.request()
  const uri=new URL(req.url())
  if(uri.origin!==origin)return route.abort()
  if(req.method()!=='GET'){
   if(uri.pathname==='/voice/event'){
    if(/What did|train|fixture|.mp4|audio"|image"/i.test(req.postData()||''))errors.push('Private event payload')
    return route.fulfill({json:{}})
   }
   writes.push(uri.pathname)
   return route.abort()
  }
  return route.continue()
 })
 /** @param {string} selector */
 const activate=selector=>mobile?page.locator(selector).tap():page.locator(selector).press('Enter')
 /** @param {string} text */
 async function ask(text){
  await page.fill('#command',text)
  await page.press('#command','Enter')
 }
 /** @param {string} path */
 async function movie(path){
  await page.goto(origin+path)
  if(path==='/studio')await activate('#upload')
  await page.setInputFiles('#file',source)
  if(path==='/watch')await page.waitForFunction(()=>document.querySelector('video')?.duration===40)
 }
 const policy=await page.request.get(origin+'/transfer-policy')
 assert.deepEqual(await policy.json(),{uploads:false},'Use a default server without UNSPOILED_ALLOW_UPLOADS')
 for(const path of ['/stories','/upload','/progressive/start','/progressive/data','/stories/'+'a'.repeat(32)+'/result']){
  const r=await page.request.post(origin+path,{headers:{'X-Unspoiled-Upload':'allow'},data:'No movie bytes'})
  assert.equal(r.status(),403)
 }
 await movie('/watch')
 assert.ok(await page.isDisabled('#describe-local'))
 await page.goto(origin+'/studio')
 assert.ok(await page.isDisabled('#upload'))
 await page.goto(origin+'/story')
 await page.locator('#file:disabled').waitFor()
 await page.route('**/transfer-policy',route=>route.fulfill({json:{uploads:true}}))
 await movie('/studio')
 await activate('#analyze')
 await movie('/story')
 await activate('#upload-clip button.primary')
 await movie('/watch')
 await activate('#describe-local')
 await activate('#talk')
 assert.ok(await page.locator('#command').evaluate(input=>input===document.activeElement))
 const text='What did she say about the train?'
 await ask(text)
 assert.equal(await page.inputValue('#command'),text)
 await page.check('#share')
 await ask('Stop sending my movie')
 assert.equal(await page.isChecked('#share'),false)
 assert.equal(dialogs.length,5)
 assert.ok(dialogs.every(message=>message.includes(origin)))
 assert.match(dialogs[3],/microphone recordings.*type instead/)
 assert.match(dialogs[4],/typed commands/)
 assert.deepEqual(writes,[])
 await page.setInputFiles('#caption-file',{name:'fixture.vtt',mimeType:'text/vtt',
  buffer:Buffer.from('WEBVTT\n\n00:00.100 --> 00:40.600\nDifferent cut.\n')})
 await page.locator('#reply').filter({hasText:'timing does not match'}).waitFor()
 assert.ok(await page.isHidden('#share-captions'))
 await page.locator('#library').selectOption('bowl')
 await page.waitForFunction(()=>document.querySelector('video')?.readyState===4)
 await page.locator('#film').evaluate(v=>{if(v instanceof HTMLVideoElement)v.currentTime=22})
 await page.waitForFunction(()=>!document.querySelector('video')?.seeking)
 /** @type {Promise<import('playwright').Route>} */
 const intercepted=new Promise((resolveRoute,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Voice request was never intercepted')),8000)
  page.route('**/voice/turn',route=>{
   clearTimeout(timer)
   resolveRoute(route)
  },{times:1}).then(()=>{
   consent=true
   return ask('What just happened?')
  }).catch(reject)
 })
 const delayed=await intercepted
 await activate('#back')
 // The client may already have cancelled the request on seek.
 await delayed.fulfill({json:{action:'question',reply:'STALE ANSWER'}}).catch(()=>{})
 await page.waitForFunction(()=>document.querySelector('video')?.currentTime===12)
 await page.waitForFunction(()=>!document.querySelector('video')?.seeking)
 assert.doesNotMatch(await page.innerText('#reply'),/STALE/)
 await page.locator('#film').evaluate(v=>{
  if(v instanceof HTMLVideoElement){
   Object.defineProperty(v,'currentSrc',{value:location.origin+'/wrong-cut.mp4'})
   return v.play()
  }
 })
 await ask('What just happened?')
 assert.match(await page.innerText('#reply'),/Answers paused/)
 assert.ok(await page.locator('#film').evaluate(v=>v instanceof HTMLVideoElement&&!v.paused))
 assert.deepEqual(errors,[])
 assert.deepEqual(writes,[])
 console.log((mobile?'Mobile':'Keyboard')+' closed routes, declined sharing, timing mismatch and stale answer passed')
}

;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  for(const profile of ['Desktop Edge','Pixel 7']){
   const page=await browser.newPage({...devices[profile],reducedMotion:'reduce',serviceWorkers:'block'})
   await verify(page,profile==='Pixel 7')
   await page.close()
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
