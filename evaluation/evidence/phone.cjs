// Full integration with real synthesis, the independent checker and llama.cpp.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const url=process.env.APP_URL||'http://127.0.0.1:4317/'
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1320,height:1024}})
  p.setDefaultTimeout(240000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  async function verify(start,action,verdict){
   const pending=p.waitForResponse('**/agent')
   await start()
   const response=await pending
   assert.equal(response.status(),200)
   const review=await response.json()
   console.log(review.action,review.steps.join(' -> '),review.trace)
   assert.equal(review.action,action)
   assert.equal(review.inspections.at(-1).verdict,verdict)
   await p.waitForSelector('#inspections [data-verdict="'+verdict+'"]')
   assert((await p.textContent('#trace')).includes(review.trace))
   assert.equal(await p.innerText('#visual-state'),action==='REWRITE'?'CHECK ACTION':'MATCH')
   assert.equal(await p.isDisabled('#approve'),action==='REWRITE')
   assert.equal(await p.locator('#inspections section').count(),review.inspections.length)
   for(const [index,reading] of review.inspections.entries()){
    const values=await p.locator('#inspections section').nth(index).locator('dd').allTextContents()
    assert.deepEqual(values.slice(0,3),[reading.first,reading.last,reading.action])
   }
   await p.locator('video').evaluate(v=>v.play())
   await p.waitForFunction(()=>document.querySelector('video').currentTime>0)
   await p.locator('video').evaluate(v=>v.pause())
   if(process.env.PROOF)await p.screenshot({path:process.env.PROOF+'/'+action+'.png',fullPage:true})
  }
  await verify(()=>p.goto(new URL('/#telephone',url).href),'REWRITE','NO')
  await verify(()=>p.getByRole('button',{name:/puts down the telephone receiver/}).click(),'KEEP','YES')
  assert.equal(await p.evaluate(()=>localStorage.getItem('unspoiled.charade.v1')),null)
  assert.deepEqual(errors,[])
  console.log('Live review of both drafts passed')
 }finally{await browser.close()}
})()
