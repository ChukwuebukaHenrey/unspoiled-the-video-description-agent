// Verify both the standalone handoff and the report served by the editor.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const url=process.env.APP_URL||'http://127.0.0.1:4317/'
;(async()=>{
 const [report,summaryFile,screenshot]=process.argv.slice(2)
 const summary=JSON.parse(fs.readFileSync(summaryFile,'utf8'))
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  for(const offline of [true,false]){
   const page=await browser.newPage({viewport:{width:390,height:844}})
   const errors=[]
   page.setDefaultTimeout(8000)
   page.on('pageerror',err=>errors.push(err.message))
   page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
   if(offline){
    page.on('request',r=>{if(r.url().startsWith('http'))errors.push(r.url())})
    await page.setContent(fs.readFileSync(report,'utf8'))
    if(screenshot)await page.screenshot({path:screenshot})
   }else{
    await page.goto(new URL('/comparison',url).href)
    await page.click('#hybrid')
    await page.waitForURL('**/hybrid')
   }
   assert.equal(await page.locator('details').count(),16)
   assert.equal(await page.locator('details summary .bad').count(),16-summary.hybrid.all.correct)
   assert.equal(await page.locator('summary').filter({hasText:'and 9B'}).count(),summary.referrals.length)
   assert.equal(await page.locator('tbody tr').first().locator('td').last().innerText(),summary.hybrid.all.correct+'/16')
   await page.locator('#H8 summary').press('Enter')
   assert.ok(await page.locator('#H8 .review').first().isVisible())
   await page.locator('details').evaluateAll(nodes=>nodes.forEach(el=>el.open=true))
   assert.equal(await page.locator('.strip img').count(),48)
   await page.waitForFunction(()=>[...document.querySelectorAll('.strip img')].every(img=>img.complete&&img.naturalWidth===320&&img.alt))
   for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:840})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.ok(await page.evaluate(()=>document.querySelector('.scroller').scrollWidth<=document.querySelector('.scroller').clientWidth))
   }
   assert.deepEqual(errors,[])
   console.log(offline?'Offline':'Served','hybrid comparison passed 16 decisions, 48 frames, keyboard and width checks')
   await page.close()
  }
 }finally{await browser.close()}
})()
