// Exercise the actual pages with a virtual cursor. This is a browser simulation.
// It cannot validate platform speech, gestures, audio ducking or pronunciation.
const {chromium,devices}=require('playwright')
const {join,dirname}=require('node:path')
const assert=require('node:assert/strict')
const origin=new URL(process.env.APP_URL||'http://127.0.0.1:3000').origin
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname),'Use a local test server')
const reader=join(dirname(require.resolve('@guidepup/virtual-screen-reader')),'../esm/index.browser.js')
const pages=['/','/watch','/listen','/agent-listen','/listen-check','/story','/studio','/visual-review']

async function start(page){
 await page.evaluate(async()=>{
  const {virtual}=await import('/__test-reader.js')
  window.reader=virtual
  await virtual.start({container:document.body})
 })
}
async function find(page,phrase,limit=45){
 const spoken=await page.evaluate(async({phrase,limit})=>{
  const heard=[]
  for(let i=0;i<limit;i++){
   await window.reader.next()
   const current=await window.reader.lastSpokenPhrase()
   heard.push(current)
   if(current===phrase||current.startsWith(phrase+', '))break
  }
  return heard
 },{phrase,limit})
 const found=spoken.at(-1)
 assert(found===phrase||found.startsWith(phrase+', '),'Could not reach "'+phrase+'". Heard '+JSON.stringify(spoken))
 console.log('  '+spoken.length+' steps → '+found)
 return spoken
}
const act=page=>page.evaluate(()=>window.reader.act())
const stop=page=>page.evaluate(()=>window.reader.stop())
async function followLink(page,path){
 // A navigation can destroy the old document before act() resolves. Require
 // the expected destination in both cases and propagate all other errors.
 await Promise.all([page.waitForURL(origin+path),act(page).catch(error=>{
  if(!error.message.includes('Execution context was destroyed'))throw error
 })])
}

async function movie(page){
 await page.goto('/')
 await start(page)
 await find(page,'link, Skip to the described scene',3)
 await followLink(page,'/listen')
 await page.waitForFunction(()=>document.querySelector('video').readyState>=1)
 await start(page)
 await find(page,'button, Play from beginning',25)
 await act(page)
 await page.waitForFunction(()=>document.querySelector('video').currentTime>0.1)
 await page.getByRole('button',{name:'Pause film'}).waitFor()
 // Guidepup 0.33 matches the old accessible name on next() after act().
 // Its keyboard command re-reads the same node after a label change.
 assert(await page.evaluate(()=>reader.activeNode===document.activeElement))
 await page.evaluate(()=>reader.press('Enter'))
 await page.getByRole('button',{name:'Resume film'}).waitFor()
 assert(await page.locator('video').evaluate(v=>v.paused))
 assert(await page.evaluate(()=>reader.activeNode===document.activeElement))
 await find(page,'switch, Audio description, checked',8)
 await act(page)
 await page.waitForFunction(()=>document.querySelector('video').readyState>=1&&
  document.querySelector('[role=switch]').getAttribute('aria-checked')==='false')
 await act(page)
 await page.waitForFunction(()=>document.querySelector('video').readyState>=1&&
  document.querySelector('[role=switch]').getAttribute('aria-checked')==='true')
 await stop(page)
}

async function scenes(page){
 await page.goto('/')
 await start(page)
 await find(page,'link, Skip to unedited clips',4)
 await followLink(page,'/agent-listen')
 await start(page)
 await find(page,'button, Play from beginning, By the fire',36)
 await act(page)
 await page.waitForFunction(()=>document.querySelector('audio').currentTime>0.1)
 await act(page)
 await page.getByRole('button',{name:'Resume, By the fire'}).waitFor()
 await stop(page)
}

async function voicePlayer(page){
 await page.goto('/')
 await start(page)
 await find(page,'link, Skip to voice player',6)
 await followLink(page,'/watch')
 await start(page)
 await find(page,'link, Skip to microphone',3)
 await act(page)
 assert.equal(await page.evaluate(()=>document.activeElement.id),'talk')
 await stop(page)
 const region=await page.locator('main').ariaSnapshot()
 assert.match(region,/button "Talk to Unspoiled"/)
 assert.match(region,/textbox "Command or scene question"/)
 assert.match(region,/button "Choose movie file"/)
 assert.match(region,/checkbox "Speak replies"/)
 assert.equal(await page.locator('#spoken').isChecked(),false)
}

async function recordings(page,mobile){
 await page.goto('/listen-check')
 await start(page)
 const spoken=await find(page,'button, Play GPU 1',24)
 assert.doesNotMatch(spoken.join(' '),/cannot play|Elephants Dream|Llamigos|Sprite Fright|Sintel/i)
 await act(page)
 await page.waitForFunction(()=>document.querySelector('audio').currentTime>0.1)
 await act(page)
 await page.getByRole('button',{name:'Resume GPU 1'}).waitFor()
 await stop(page)
 // Verify the browser tree independently of the JS simulator, including collapsed notes.
 const snapshot=await page.locator('body').ariaSnapshot()
 assert.doesNotMatch(snapshot,/Elephants Dream|Llamigos|Sprite Fright|Sintel/i)
 assert.equal((snapshot.match(/button "(?:Resume|Play) GPU [123]"/g)||[]).length,3)
 const trigger=control=>mobile?control.tap():control.press('Enter')
 await trigger(page.getByRole('button',{name:'Resume GPU 1'}))
 await page.getByRole('button',{name:'Pause GPU 1'}).waitFor()
 await trigger(page.getByRole('button',{name:'Play GPU 2'}))
 await page.waitForFunction(()=>document.querySelectorAll('audio')[1].currentTime>0.1)
 assert.deepEqual(await page.locator('audio').evaluateAll(list=>list.map(a=>a.paused)),[true,false,true])
 await page.route('**/sample/gpu/GPU-1.m4a',r=>r.abort(),{times:1})
 await page.reload()
 const retry=page.getByRole('button',{name:'Retry GPU 1'})
 await retry.waitFor()
 const card=page.locator('article').first()
 const status=card.getByRole('status')
 assert.match(await status.innerText(),/GPU 1 could not play/)
 assert(await card.getByRole('link',{name:'Download GPU 1'}).isVisible())
 await trigger(retry)
 await page.waitForFunction(()=>document.querySelector('audio').currentTime>0.1)
 assert.equal(await status.innerText(),'')
 assert(await card.getByRole('button',{name:'Pause GPU 1'}).evaluate(el=>el===document.activeElement))
}

async function inspect(page,path){
 await page.goto(path)
 await page.evaluate(()=>document.fonts.ready)
 if(path==='/studio')await page.locator('#upload-info').filter({hasText:/upload/i}).waitFor()
 await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
 const result=await page.evaluate(async()=>{
  const {violations,incomplete}=await window.axe.run({resultTypes:['violations']})
  return {violations:violations.map(({id,nodes})=>[id,nodes.map(n=>n.target)]),manual:incomplete.map(v=>v.id)}
 })
 console.log('  '+path+' '+JSON.stringify(result))
 return result.violations.map(v=>[path,...v])
}

;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
  args:['--force-renderer-accessibility']})
 try{
  const errors=[]
  for(const mobile of [false,true]){
   console.log(mobile?'Chromium mobile touch emulation 320×640':'Chromium desktop 1440×900')
   // Inject local test packages only in this isolated browser. No change to the site's CSP.
   const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',reducedMotion:'reduce',bypassCSP:true,
    ...(mobile?{...devices['Pixel 7'],viewport:{width:320,height:640}}:{viewport:{width:1440,height:900}})})
   page.setDefaultTimeout(15000)
   page.on('pageerror',error=>errors.push(error.message))
   await page.route('**/*',route=>{
    const req=route.request()
    const url=new URL(req.url())
    if(url.origin!==origin||req.method()!=='GET')return route.abort()
    if(url.pathname==='/__test-reader.js')return route.fulfill({path:reader,contentType:'text/javascript'})
    return route.continue()
   })
   await movie(page)
   await scenes(page)
   await voicePlayer(page)
   await recordings(page,mobile)
   for(const path of pages)errors.push(...await inspect(page,path))
   await page.close()
  }
  assert.deepEqual(errors,[])
  console.log('Virtual navigation, media recovery and '+pages.length*2+' axe scans passed.')
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
