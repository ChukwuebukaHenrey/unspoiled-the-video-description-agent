const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const url=process.env.APP_URL||'http://127.0.0.1:4317'
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  const routes=[new URL('/listen',url).href]
  if(process.argv[2])routes.push(pathToFileURL(process.argv[2]).href)
  for(const route of routes){
   const p=await b.newPage({viewport:{width:390,height:838},reducedMotion:'reduce'})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
   if(route.startsWith('file:'))p.on('request',r=>{if(r.url().startsWith('http'))errors.push('Network dependency')})
   p.setDefaultTimeout(60000)
   if(route.startsWith('file:'))await p.setContent(require('node:fs').readFileSync(process.argv[2],'utf8'))
   else await p.goto(route)
   const player=p.locator('video'),toggle=p.getByRole('switch',{name:'Audio description'})
   await p.waitForFunction(()=>document.querySelector('video').readyState>=1)
   assert.equal(await toggle.getAttribute('aria-checked'),'true')
   const seek=t=>player.evaluate((v,n)=>{v.currentTime=n},t)
   const timestamp=()=>player.evaluate(v=>v.currentTime)
   const voice=p.getByRole('combobox',{name:'Voice'})
   assert.equal(await voice.inputValue(),'heart')
   const mode=p.getByRole('combobox',{name:'Description mode'})
   const manifest=JSON.parse(require('node:fs').readFileSync('data/sample/modes/index.json'))
   const length=key=>40+manifest[key].reduce((s,[,n])=>s+n,0)
   const ready=()=>p.waitForFunction(()=>!document.querySelector('#mode').disabled&&document.querySelector('video').readyState>=1)
   const duration=()=>player.evaluate(v=>v.duration)
   assert.equal(await mode.inputValue(),'adaptive')
   assert(Math.abs(await duration()-length('adaptive-heart'))<.05)
   await seek(length('adaptive-heart')-4)
   await mode.selectOption('standard')
   await ready()
   assert(Math.abs(await timestamp()-36)<.1)
   assert(Math.abs(await duration()-40)<.05)
   await mode.selectOption('extended')
   await ready()
   assert(Math.abs(await timestamp()-(length('extended-heart')-4))<.1)
   await mode.selectOption('adaptive')
   await ready()
   // Switching voices inside the first hold should retain its midpoint.
   const [freeze,len]=manifest['adaptive-heart'][0]
   await seek(freeze+len/2)
   await voice.selectOption('michael')
   await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Michael'))
   let soundTime=freeze
   for(const [at,n] of manifest['adaptive-michael'])if(at<=freeze)soundTime+=at===freeze?n/2:n
   assert(Math.abs(await timestamp()-soundTime)<.1)
   await seek(17.5+manifest['adaptive-michael'].filter(([at])=>at<17.5).reduce((s,[,n])=>s+n,0))
   assert.equal(await p.locator('[download*="Michael"]').count(),3)
   if(!route.startsWith('file:')){
    assert.ok((await player.getAttribute('src')).endsWith('michael.mp4'))
    for(const type of ['vtt','m4a','mp4']){
     assert.equal(await p.locator('[data-type="'+type+'"]').getAttribute('href'),'/sample/modes/adaptive-michael.'+type)
    }
   }
   await toggle.focus()
   await p.keyboard.press('Space')
   await p.waitForFunction(()=>document.querySelector('#notice').textContent.startsWith('Original'))
   assert(Math.abs(await timestamp()-17.5)<.1)
   assert.equal(await toggle.getAttribute('aria-checked'),'false')
   assert(await voice.isDisabled())
   assert(await mode.isDisabled())
   await p.getByRole('button',{name:'Back 5 seconds'}).click()
   assert(Math.abs(await timestamp()-12.5)<.1)
   await player.evaluate(v=>v.play())
   await p.waitForFunction(()=>document.querySelector('video').currentTime>12.7)
   await toggle.click()
   await p.waitForFunction(()=>!document.querySelector('video').paused&&document.querySelector('video').currentTime>12.8)
   assert.equal(await toggle.getAttribute('aria-checked'),'true')
   assert.equal(await voice.inputValue(),'michael')
   await voice.selectOption('heart')
   await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Heart')&&
    !document.querySelector('video').paused&&document.querySelector('video').currentTime>12.8)
   assert.equal(await p.locator('[download*="Heart"]').count(),3)
   await player.evaluate(v=>v.pause())
   assert(await timestamp()<17)
   await mode.selectOption('extended')
   await ready()
   if(!route.startsWith('file:')){
    await p.reload()
    await ready()
    assert.equal(await mode.inputValue(),'extended')
   }
   for(const width of [320,390,810,1440]){
    await p.setViewportSize({width,height:940})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
   assert.equal(await p.locator('[download]').count(),3)
   assert.deepEqual(errors,[])
   console.log(route.startsWith('file:')?'Offline':'Served','player, switch position, replay, keyboard, downloads and widths passed')
   await p.close()
  }
 }finally{await b.close()}
})()
