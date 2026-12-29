// Optional experiment on a private, shot-aware server. Exercise the real model,
// Kokoro, audio clock and the spoken-history boundary. No route stubs.
const assert=require('node:assert/strict')
const {resolve}=require('node:path')
const {chromium}=require('../accessibility/node_modules/playwright')
const url=new URL('/watch',process.env.APP_URL||'http://127.0.0.1:4385')
assert.ok(['localhost','127.0.0.1'].includes(url.hostname))
const movie=resolve(__dirname,'../../.local/transfer/sintel.mp4')

async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 const page=await browser.newPage({serviceWorkers:'block'})
 const at=id=>page.locator('#'+id)
 const errors=[],seen=new Set()
 const response=path=>page.waitForResponse(r=>r.url().endsWith(path))
 page.on('pageerror',e=>errors.push(e))
 const seek=async time=>{
  await at('film').evaluate((v,time)=>{v.pause();v.currentTime=time},time)
  await page.waitForFunction(time=>{
   const v=document.querySelector('#film')
   return !v.seeking&&v.paused&&v.readyState>=2&&Math.abs(v.currentTime-time)<.03
  },time)
 }
 const ask=async question=>{
  const pending=response('/voice/turn')
  await at('command').fill(question)
  await at('command').press('Enter')
  const r=await pending
  assert.equal(r.status(),200)
  await page.waitForFunction(()=>document.querySelector('#talk').dataset.phase==='idle')
  const {trace,reply,source,outcome}=await r.json()
  console.log('answer',JSON.stringify({trace,reply,source,outcome}))
  return reply
 }
 try{
  page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
  await page.goto(url.href)
  await at('spoken').uncheck()
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),at('choose').click()])
  await chooser.setFiles(movie)
  await page.waitForFunction(()=>document.querySelector('#film').duration>=888)
  await seek(120)
  const begin=performance.now()
  const [opened]=await Promise.all([response('/progressive/start'),at('describe-local').click()])
  assert.equal(opened.status(),201)
  console.log('start',(await opened.json()).trace)
  let cue
  for(;;){
   const data=await (await response('/progressive/status')).json()
   assert.notEqual(data.state,'error',data.error)
   assert.ok(!data.failures&&!data.late)
   if(!seen.has(data.trace)||data.lines.length){
    console.log('checked',JSON.stringify({trace:data.trace,windows:data.windows,through:data.through,count:data.count,
      time:(performance.now()-begin)/1000}))
    seen.add(data.trace)
   }
   if(data.through>=128){cue=data.lines[0];break}
   assert.ok(performance.now()-begin<430000)
  }
  assert.ok(cue,'Model supplied no playable line in the sampled handoff')
  const {text,start,end}=cue
  console.log('generated',JSON.stringify({text,start,end}))
  assert.ok(start>=125&&end<=128)
  assert.doesNotMatch(await ask('What just happened?'),/bowl/i)
  await at('play').click()
  await page.waitForFunction(t=>document.querySelector('#film').currentTime>=t,end+.15)
  await at('play').click()
  await page.waitForFunction(()=>document.querySelector('#film').paused)
  const metrics=(await response('/progressive/status')).request().postDataJSON().playback
  console.log('clock',JSON.stringify(metrics))
  assert.equal(metrics.finished,1)
  assert.equal(metrics.interrupted,0)
  const answer=await ask('What just happened?')
  assert.ok(answer.includes(text))
  await seek(120)
  await response('/progressive/status')
  assert.doesNotMatch(await ask('What just happened?'),/bowl/i)
  const [stopped]=await Promise.all([response('/progressive/stop'),at('describe-local').click()])
  assert.equal(stopped.status(),200)
  console.log('stopped',JSON.stringify(stopped.request().postDataJSON().playback))
  assert.deepEqual(errors,[])
 }finally{
  if((await at('describe-local').textContent()).includes('Stop'))await at('describe-local').click()
  await browser.close()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})
