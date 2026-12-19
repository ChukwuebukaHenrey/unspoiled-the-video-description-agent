// Use a fresh browser context and the private receipt from run.mjs.
// Playback, the rendered WAV duration, both reviews and the images are real.
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const cases=require('./cases.json')
const [receipt,...indices]=process.argv.slice(2)
const {id}=JSON.parse(fs.readFileSync(receipt))
const url=new URL('/studio',process.env.APP_URL||'http://127.0.0.1:4317')
assert.match(id,/^[a-f0-9]{32}$/)
assert.ok(['127.0.0.1','localhost'].includes(url.hostname))
url.hash=id
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  const page=await b.newPage({viewport:{width:1260,height:880},reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
  page.setDefaultTimeout(180000)
  await page.goto(url.href)
  for(const n of indices.length?indices:[0,1,3,6]){
   const [cue,text,expected]=cases[n]
   await page.getByTitle('Pause '+(Number(cue.slice(1))+1)).click()
   await page.fill('#line',text)
   const review=page.waitForResponse('**/review')
   await page.click('#render')
   const assessment=await (await review).json()
   assert.equal(assessment.tracked,true)
   assert.equal(assessment.status,expected)
   const button=page.locator('#switch-frames')
   await button.waitFor({state:'visible'})
   const frames=width=>page.waitForFunction(w=>{
    const imgs=Array.from(document.querySelectorAll('#samples img'))
    return imgs.length===3&&imgs.every(i=>i.complete&&i.naturalWidth===w)
   },width)
   await frames(640)
   await button.focus()
   await page.keyboard.press('Space')
   await frames(320)
   await page.keyboard.press('Enter')
   await frames(640)
   const answer=page.waitForResponse('**/agent')
   await page.click('#ask-agent')
   assert(await page.isDisabled('#approve'))
   const agent=await (await answer).json()
   await page.waitForSelector('#inspections section')
   assert.ok(agent.steps.includes(assessment.people?'posture_opinion':'track_opinion'))
   assert.equal(agent.action,expected==='supported'?'KEEP':'REWRITE')
   const inspection=await page.innerText('#inspections')
   assert.match(inspection,assessment.people?/4B · People in the shot/:/4B · Object and motion/)
   assert.match(inspection,assessment.people?/9B · Who moved/:/9B · Object in context/)
   if(cue==='C0'){
    assert.ok(agent.steps.includes('measure_height'))
    assert.match(inspection,/down \d+ pixels across \d+ of \d+ frames/)
   }
   assert.equal(await page.isEnabled('#approve'),expected==='supported')
   assert.equal(await page.isVisible('#override'),expected==='conflict')
   assert.equal(await page.isChecked('#override'),false)
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:920})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
   if(process.env.SHOT_DIR&&expected==='supported'){
    await page.locator('#evidence').screenshot({path:process.env.SHOT_DIR+'/'+cue+'-frames.png'})
   }
   await page.fill('#line','A new sentence.')
   assert(await page.isHidden('#evidence'))
   assert(await page.isDisabled('#approve'))
   console.log('Case',n,'passed',assessment.status,agent.action,'frame switch, approval state and layout')
  }
  assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(String(e).replaceAll(id,'[project]'));process.exitCode=1})
