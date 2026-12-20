// Exercise the real local sample service, including video playback. Only
// requests for this test's freshly created copies can mutate the server.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const base='http://127.0.0.1:'+Number(process.env.PORT||3000)
const read=p=>JSON.parse(fs.readFileSync('data/sample/gpu/'+p))

async function check(browser,entry,width){
 const page=await browser.newPage({viewport:{width,height:760},isMobile:width<400,serviceWorkers:'block'})
 const dir='/stories/example/'+entry.example
 let project,opened=0,deleted=false
 const errors=[]
 page.setDefaultTimeout(9500)
 page.on('pageerror',()=>errors.push('script error'))
 await page.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url())
  if(u.origin===base){
   if(req.method()==='GET')return r.continue()
   if(req.method()==='POST'&&u.pathname===dir&&opened++===0&&!req.headers()['x-compute'])return r.continue()
   if(project&&req.method()==='DELETE'&&u.pathname===project)return r.continue()
  }
  errors.push('unexpected request')
  return r.abort()
 })
 try{
  await page.goto(base+'/story')
  const button=page.locator('[data-example="'+entry.example+'"]')
  await button.waitFor()
  const response=page.waitForResponse(r=>r.url()===base+dir)
  await button.press('Enter')
  const out=await response
  assert.equal(out.status(),201)
  const {id}=await out.json()
  assert(/^[a-f0-9]{32}$/.test(id))
  project='/stories/'+id
  await page.locator('#review').waitFor()
  assert(await page.locator('#sample-note').isVisible())
  assert.equal(await page.locator('#review input:checked').count(),0)
  assert(await page.locator('#make').isDisabled())
  const sample=read(entry.example+'/example.json')
  const saved=await (await page.request.get(base+project)).json()
  assert.equal(saved.attempt,entry.trial)
  assert.equal(saved.compute,'saved')
  assert.deepEqual(saved.traces,sample.traces)
  assert.deepEqual(saved.events.map(e=>e.line),sample.events.map(e=>e.line))
  const offered=await page.locator('#review .line').evaluateAll(nodes=>nodes.map(e=>e.value))
  for(const event of saved.events)if(event.line)assert(offered.includes(event.line))
  const line=page.locator('#review .line').first(),row=page.locator('#review .cue').first()
  const hint=row.locator('.side-check'),box=row.locator('[type="checkbox"]')
  for(const [phrase,warn] of [['A person lifts the right hand.',true],['A person left the room.',false],
    ['A figure changes hands.',true],['',false]]){
   await line.fill(phrase)
   assert.equal(await hint.isVisible(),warn)
   for(const field of [line,box])assert.equal(await field.getAttribute('aria-describedby'),warn?await hint.getAttribute('id'):null)
   assert.equal(await box.isChecked(),false)
  }
  await line.fill(offered[0])
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.locator('#film').evaluate(async v=>{v.muted=true;await v.play()})
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>0)
  await page.locator('#film').evaluate(v=>v.pause())
  page.once('dialog',d=>d.accept())
  const removed=page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url()===base+project)
  await page.locator('#erase').press('Enter')
  assert.equal((await removed).status(),200)
  assert.equal((await page.request.get(base+project)).status(),404)
  assert.equal((await page.request.get(base+project+'/film.mp4')).status(),404)
  deleted=true
  assert.equal(opened,1)
  assert.deepEqual(errors,[])
  console.log(width+'px',entry.example,entry.trial,saved.events.length,'shots and',saved.traces.length,'traces. Unchecked, playable and deleted.')
 }finally{
  if(project&&!deleted)await page.request.delete(base+project)
  await page.close()
 }
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  for(const width of [320,1280])for(const entry of read('recordings.json'))await check(browser,entry,width)
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.replace(/[a-f0-9]{32}/g,'[private id]'));process.exitCode=1})
