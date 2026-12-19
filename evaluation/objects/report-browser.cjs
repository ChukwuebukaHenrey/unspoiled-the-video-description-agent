const fs=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const url=new URL('/listen',process.env.APP_URL||'http://127.0.0.1:4317')
assert.ok(['127.0.0.1','localhost'].includes(url.hostname))
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  for(const offline of [false,true]){
   const p=await b.newPage({viewport:{width:390,height:846},reducedMotion:'reduce'})
   const errors=[]
   p.setDefaultTimeout(15000)
   p.on('pageerror',e=>errors.push(e.name))
   p.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
   p.on('request',r=>{
    if(r.url().startsWith('http')&&(offline||new URL(r.url()).origin!==url.origin))errors.push('External dependency')
   })
   if(offline)await p.setContent(fs.readFileSync('public/visual-review.html','utf8'))
   else{
    await p.goto(url.href)
    await p.getByRole('link',{name:'Review the scene checks'}).click()
    await p.waitForURL('**/visual-review')
   }
   await p.locator('h1').waitFor()
   assert.equal(await p.locator('tbody tr').count(),15)
   assert.equal(await p.locator('td.miss').count(),0)
   assert.equal(await p.locator('td a[href^="https://"][href*="sentry.io/"]').count(),28)
   assert.equal(await p.locator('details').count(),2)
   for(const detail of await p.locator('summary').all()){
    await detail.focus()
    await p.keyboard.press('Enter')
   }
   assert.equal(await p.locator('details[open]').count(),2)
   await p.waitForFunction(()=>Array.from(document.images).every(i=>i.naturalWidth>0))
   assert.equal(await p.locator('section img').count(),12)
   for(const width of [320,390,810,1280]){
    await p.setViewportSize({width,height:900})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
   const saved=p.waitForEvent('download')
   await p.locator('[download]').click()
   const file=await saved
   const results=JSON.parse(fs.readFileSync(await file.path()))
   assert.equal(results.rows.length,15)
   assert.equal(results.summary.original.agent.caught,2)
   assert.deepEqual(errors,[])
   console.log(offline?'Offline':'Served','report, 15 cases, 12 images, keyboard, widths, JSON download and trace links passed')
   await p.close()
  }
 }finally{await b.close()}
})()
