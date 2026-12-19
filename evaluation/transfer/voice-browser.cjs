// Real synthesis and playback. Isolate the editor from the optional vision
// models so this regression check can run with only the voice files installed.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const url=new URL('/studio',process.env.APP_URL||'http://127.0.0.1:4317')
assert.ok(['127.0.0.1','localhost'].includes(url.hostname))
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  const p=await browser.newPage({viewport:{width:360,height:800},reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
  p.setDefaultTimeout(45000)
  const post=data=>p.request.post(new URL('/evaluate',url).href,{data})
  const defaultRender=await (await post({id:'V0',text:'A man looks down.'})).json()
  assert.equal(defaultRender.voice,'heart')
  assert.equal(defaultRender.narrated,true)
  assert.equal((await post({id:'V0',text:'A man looks down.',voice:'missing'})).status(),400)
  await p.route('**/review',route=>route.fulfill({json:{status:'supported'}}))
  await p.route('**/agent',route=>route.fulfill({json:{action:'HOLD',proposed:'HOLD',steps:['limits'],inspections:[]}}))
  const render=async(action,expected)=>{
   const response=p.waitForResponse('**/evaluate')
   await action()
   const r=await response
   const result=await r.json()
   assert.equal(r.request().postDataJSON().voice,expected)
   assert.equal(result.voice,expected)
   assert.ok(result.narrated&&result.seconds>0)
   assert.equal(await p.inputValue('#voice'),expected)
   await p.waitForFunction(trace=>{
    const v=document.querySelector('video')
    return v.readyState>=2&&v.currentSrc.endsWith(trace+'.mp4')
   },result.trace)
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   return result
  }
  const initial=await render(()=>p.goto(url.href),'heart')
  assert.deepEqual(await p.locator('#voice option').allTextContents(),['Heart','Michael'])
  const alternate=await render(()=>p.selectOption('#voice','michael'),'michael')
  assert.notEqual(initial.seconds,alternate.seconds)
  await p.waitForSelector('#approve:enabled')
  await p.click('#approve')
  assert(await p.isEnabled('#export'))
  await render(()=>p.selectOption('#voice','heart'),'heart')
  assert(await p.isDisabled('#export'))
  await render(()=>p.goto(url.href+'#telephone'),'heart')
  const saved={V0:{text:'A man looks down.',voice:'classic',seconds:2}}
  await p.evaluate(data=>localStorage.setItem('unspoiled.charade.v1',JSON.stringify(data)),saved)
  const migrated=await render(()=>p.goto(url.href),'heart')
  assert.equal(migrated.text,saved.V0.text)
  assert.equal(migrated.seconds,defaultRender.seconds)
  assert(await p.isDisabled('#export'))
  assert.match(await p.innerText('#message'),/New voice/)
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('unspoiled.charade.v1'))),saved)
  await p.goto(new URL('/listen',url).href)
  await p.selectOption('#voice','michael')
  await render(()=>p.goto(url.href),'michael')
  assert.deepEqual(errors,[])
  console.log('API, studio, telephone, narrator preference, measured timing, legacy drafts and export protection passed')
 }finally{await browser.close()}
})()
