// Submit typed requests through the real UI. Each standalone request
// begins after a seek or source change, with a fresh conversation.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {original,variants,extra,check} from './requests.mjs'
const require=createRequire(import.meta.url)
const {chromium}=require('../accessibility/node_modules/playwright')
const url=new URL('/watch',process.env.APP_URL||'http://127.0.0.1:4317')
assert(['localhost','127.0.0.1'].includes(url.hostname))
const baseline=process.argv.includes('--baseline')
const groups=baseline?{original}:{original,variants,extra}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
try{
 const page=await browser.newPage({reducedMotion:'reduce'})
 page.setDefaultTimeout(90000)
 page.on('dialog',d=>d.type()==='confirm'&&/^Send typed commands/.test(d.message())?d.accept():d.dismiss())
 await page.goto(url.href)
 await page.locator('#spoken').uncheck()
 const player=page.locator('#film')
 let item='bowl'
 for(const [group,rows] of Object.entries(groups)){
  let passed=0
  for(const [index,row] of rows.entries()){
   const [question,,,params={}]=row
   const next=params.item||'bowl'
   if(item!==next){
    if(next==='local'){
     const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#choose').click()])
     await picker.setFiles(resolve('data/sample/modes/adaptive-heart.mp4'))
    }
    else await page.locator('#library').selectOption(next)
    item=next
   }
   await page.waitForFunction(id=>document.querySelector('#library').value===id&&
     document.querySelector('video').readyState>=2,item)
   if(item==='local')await page.locator('#share').setChecked(params.permitFrame===true)
   const time=params.time??22
   await player.evaluate(async (v,at)=>{
    v.pause()
    v.volume=.4
    for(const position of [at-1,at]){
     await new Promise(resolve=>{v.addEventListener('seeked',resolve,{once:true});v.currentTime=position})
    }
   },time)
   const play=/are we playing|pause and tell/i.test(question)
   if(play)await page.locator('#play').click()
   const input=page.locator('#command')
   await input.fill(question)
   const [response]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/voice/turn')),input.press('Enter')])
   const data=await response.json()
   assert.equal(response.status(),200)
   assert.match(data.trace,/^[0-9a-f]{32}$/)
   await page.waitForFunction(()=>document.querySelector('#talk').dataset.phase==='idle')
   const frozen=await player.evaluate(v=>v.paused)
   const ok=check(data,row)&&(!row[2]?.stayPaused||frozen)
   if(ok)passed++
   const {action,source,outcome,reply,trace,seconds,stayPaused}=data
   console.log(JSON.stringify({group,index:index+1,ok,action,source,outcome,reply,trace,seconds,stayPaused}))
  }
  console.error(group,passed+'/'+rows.length)
  if(passed!==rows.length&&!baseline)process.exitCode=1
 }
}finally{await browser.close()}
