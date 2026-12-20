// Local release gate for the private kit. Never upload or navigate off the app.
const {chromium,devices}=require('../evaluation/accessibility/node_modules/playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const base=new URL('/submission/',process.env.APP_URL||'http://127.0.0.1:3000')
assert.equal(base.hostname,'127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  for(const profile of ['Desktop Edge','Pixel 7']){
   const page=await browser.newPage({...devices[profile],serviceWorkers:'block'})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   page.on('console',msg=>{if(msg.type()==='error')errors.push([msg.location().url,msg.text().slice(0,120)])})
   page.on('request',r=>{if(!r.url().startsWith(base.href))errors.push('Unexpected origin')})
   const res=await page.goto(base.href+'Review.html')
   assert.equal(res.status(),200)
   const player=page.locator('video')
   await player.evaluate(async v=>{v.muted=true;await v.play();v.currentTime=148})
   await page.waitForFunction(()=>{
    const v=document.querySelector('video')
    return v.currentTime>148.15&&v.textTracks[0]?.cues?.length>=40
   })
   await player.evaluate(v=>v.pause())
   const excerpt=page.locator('audio[src="feature-listening.m4a"]')
   const timing=await excerpt.evaluate(async a=>{a.muted=true;await a.play();a.pause();return a.duration})
   assert.ok(Math.abs(timing-16)<.05,'The feature film audition is missing or truncated')
   for(const details of await page.locator('details').all())await details.locator('summary').click()
   await page.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0))
   assert.equal(await page.locator('img').count(),6)
   const links=await page.locator('details a[href*="sentry.io/explore/traces/trace/"]').evaluateAll(nodes=>nodes.map(n=>n.href))
   assert.equal(new Set(links).size,6)
   for(const link of links)assert.match(link,/^https:\/\/chukwuebuka-henry\.sentry\.io\/explore\/traces\/trace\/[a-f0-9]{32}\/$/)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow')
   const inputs=await page.locator('#links input').all()
   assert.equal(inputs.length,6)
   for(const [i,field] of inputs.entries())await field.fill('https://assets.example.org/file'+i)
   await inputs[0].fill('https://private--preview.chatgpt.site/')
   await page.locator('#links button').click()
   assert.match(await page.locator('#feedback').textContent(),/Enter a public/)
   await inputs[0].fill('https://video.example.org/feature(1)')
   await inputs[1].fill(links[0])
   await page.locator('#links button').click()
   assert.match(await page.locator('#feedback').textContent(),/Enter a public/)
   await inputs[1].fill('https://assets.example.org/file1')
   await page.locator('#links button').click()
   const text=await page.locator('#draft').inputValue()
   assert.doesNotMatch(text,/REPLACE_/)
   assert.ok(text.includes('https://video.example.org/feature%281%29'))
   assert.deepEqual(errors,[])
   if(profile==='Desktop Edge'){
    const archive=await page.request.get(base.href+'Unspoiled-submission.zip')
    assert.equal(archive.status(),200)
    assert.ok((await archive.body()).equals(readFileSync('/workspace/Unspoiled-submission.zip')))
    for(const path of ['.local/keys','assemble.py','secret.json','preview.mjs','../.env.sentry']){
     assert.equal((await page.request.get(base.href+path)).status(),404)
    }
   }
   console.log(profile,'movie, English captions, evidence, layout, private link rejection and draft passed')
   await page.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
