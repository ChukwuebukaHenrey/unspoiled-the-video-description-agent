// Regression checks for the Okayish transitions and keyboard shortcuts.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const url=process.env.APP_URL||'http://127.0.0.1:4317'
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
  p.setDefaultTimeout(15000)
  const jump=(target,offset=0)=>p.evaluate(([selector,dy])=>{
   const start=selector?document.querySelector(selector).getBoundingClientRect().top+scrollY:0
   scrollTo({top:start+innerHeight*dy,behavior:'instant'})
  },[target,offset])
  await p.goto(url,{waitUntil:'domcontentloaded'})
  assert.equal(await p.locator('.loader>div').count(),7)
  await p.waitForSelector('.loader',{state:'detached'})
  await p.tap('.mood')
  await p.waitForSelector('.face.calm')
  await p.tap('.links button')
  assert.equal(await p.locator('#menu').evaluate(n=>n.inert),false)
  await p.keyboard.press('Escape')
  assert(await p.locator('#menu').evaluate(n=>n.inert))
  await jump('.runway')
  const screenAt=threshold=>p.waitForFunction(y=>{
   const t=getComputedStyle(document.querySelector('.reel .device img')).transform
   if(t==='none')return false
   const pos=new DOMMatrix(t).m42
   return y>0?pos>y:Math.abs(pos)<2
  },threshold)
  await screenAt(680)
  await jump('.runway',2.65)
  await screenAt(0)
  await jump('.questions')
  await p.tap('[aria-controls=a2]')
  assert.equal(await p.getAttribute('[aria-controls=a2]','aria-expanded'),'true')
  assert.equal(await p.getAttribute('[aria-controls=a1]','aria-expanded'),'false')
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.waitForSelector('html[data-paused]')
  await jump('')
  for(const [width,height] of [[320,640],[390,840],[768,1024],[810,700],[1200,850],[1440,900],[1680,980]]){
   await p.setViewportSize({width,height})
   await p.waitForFunction(w=>innerWidth===w,width)
   const fits=await p.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    return document.documentElement.scrollWidth===innerWidth && rect('.bar').right<=innerWidth &&
     rect('.words>.action').bottom<rect('.columns>div:nth-child(4)>div').top
   })
   assert(fits,'Hero overlap or overflow at '+width)
  }
  await p.emulateMedia({reducedMotion:'no-preference'})
  await jump('.wall')
  const ticker=p.locator('.ticker>div').first()
  const before=await ticker.evaluate(n=>n.style.transform)
  await p.waitForFunction(start=>document.querySelector('.ticker>div').style.transform!==start,before)
  await p.click('.motion-control')
  assert.equal('Play motion',await p.innerText('.motion-control'))
  assert.equal('',await ticker.evaluate(n=>n.style.transform))
  await p.click('.motion-control')
  await jump('')
  await p.locator('footer a[href="/studio"]').focus()
  await p.waitForFunction(()=>scrollY+innerHeight>=document.documentElement.scrollHeight-2)
  await p.goto(url,{waitUntil:'domcontentloaded'})
  await p.keyboard.press('Tab')
  await p.waitForSelector('.loader',{state:'detached'})
  assert(await p.locator('.skip').evaluate(link=>link===document.activeElement))
  await p.keyboard.press('Enter')
  await p.waitForURL('**/studio')
  assert.deepEqual(errors,[])
  console.log('Intro, menu, face, reel, FAQ, widths, reduced motion, ticker, footer and keyboard entry passed')
 }finally{await browser.close()}
})()
