const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
 const p=await browser.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(120000)
 await p.goto(new URL('/studio',process.env.APP_URL||'http://127.0.0.1:3000/').href)
 const ready=()=>p.waitForFunction(()=>!document.querySelector('#evidence').hidden && document.querySelector('#visual-state').textContent!=='CHECKING…')
 for(const title of ['The telephone','On the ledge','The struggle']){
  await p.getByTitle(title).click()
  if(title==='The struggle')await p.selectOption('#take','scoped')
  await ready()
  assert(await p.isDisabled('#approve'))
  await p.waitForFunction(()=>[...document.querySelectorAll('#samples img')].every(x=>x.naturalWidth>0))
  if(title==='The struggle'){
   assert.equal(await p.innerText('#visual-state'),'CORRECTION NEEDED')
   assert(await p.isHidden('#apply'))
   assert(await p.isHidden('#confirm'))
   assert(await p.isDisabled('#approve'))
   console.log('Uncertain footage held, hard timing check preserved')
   continue
  }
  assert.equal(await p.innerText('#visual-state'),'CHECK ACTION')
  const correction=await p.innerText('#suggested')
  await p.click('#apply')
  await ready()
  assert.equal(await p.inputValue('#line'),correction)
  assert.equal(await p.innerText('#visual-state'),'MATCH')
  await p.waitForSelector('#approve:enabled')
  await p.waitForFunction(()=>document.querySelector('video').currentTime>0)
  console.log(title,correction,'verified')
 }
 await p.route('**/review',r=>r.abort())
 await p.getByTitle('At the desk').click()
 await ready()
 assert.equal(await p.innerText('#visual-state'),'OFFLINE')
 assert(await p.isDisabled('#approve'))
 await p.check('#override')
 await p.waitForSelector('#approve:enabled')
 await p.fill('#line','Another line.')
 assert(await p.isDisabled('#approve'))
 assert(await p.isHidden('#evidence'))
 assert.deepEqual(errors,[])
 console.log('Offline review and invalidation verified')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
