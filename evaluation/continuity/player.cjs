// Exercise the hosted player and the single-file download in headless Chromium.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const port=Number(process.env.PORT||4317)
const host='http://127.0.0.1:'+port
const urls=[host+'/agent-listen']
const delivery=process.argv.includes('--delivery')
const keys=['bowl','telephone']
if(delivery||process.argv.includes('--movement'))keys.push('meadow')
if(delivery)keys.push('llamigos')
const offline=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
if(offline)urls.push(offline)
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const url of urls){
   const local=!url.startsWith('http://')
   const p=await browser.newPage({viewport:{width:1200,height:820},reducedMotion:'reduce'})
   p.setDefaultTimeout(15000)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   if(local)await p.route(/^https?:/,route=>{errors.push('Offline file made a request');route.abort()})
   if(local)await p.setContent(fs.readFileSync(url,'utf8'))
   else await p.goto(url)
   await p.waitForFunction(()=>[...document.querySelectorAll('audio')].every(e=>e.readyState>=1))
   const sections=await p.locator('section').all()
   assert.equal(sections.length,keys.length)
   assert.equal(await p.locator('audio').count(),keys.length*2)
   if(delivery){
    assert.equal(await p.locator('nav a').count(),keys.length)
    assert.equal(await p.locator('a[href="/story"],a[href="/listen"]').count(),local?0:2)
    for(const version of ['2.5','3.0','4.0'])assert(await p.locator('a[href="https://creativecommons.org/licenses/by/'+version+'/"]').count())
    if(local)assert.equal(await p.locator('a[href^="/"]').count(),0)
   }
   const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await fits()
   if(!local)await p.screenshot({path:'.local/continuity/desktop.png',fullPage:true})
   for(const width of [320,390,781,1080,1101,1360]){
    await p.setViewportSize({width,height:820})
    await fits()
    if(delivery){
     const columns=await p.locator('.scenes').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length)
     assert.equal(columns,width<=780?1:2)
    }
   }
   await p.setViewportSize({width:360,height:800})
   for(const [i,s] of sections.entries()){
    const key=keys[i]
    const base='data/sample/agent/'+key
    if(delivery){
     const title=await s.locator('h2').innerText()
     await p.locator('nav a[href="#'+key+'"]').focus()
     await p.keyboard.press('Enter')
     await p.waitForFunction(id=>document.activeElement.id===id,key)
     assert.equal(await s.locator('summary').getAttribute('aria-label'),'Read or replay each line, '+title)
    }
    const vtt=fs.readFileSync(base+'.vtt','utf8').trim().split('\n\n').slice(1)
    const playback=s.locator('audio')
    const mixed=playback.first(),voice=playback.last()
    const near=async(el,t)=>assert(Math.abs(await el.evaluate(a=>a.currentTime)-t)<.65)
    assert(await mixed.isVisible()&&await voice.isHidden())
    const jump=s.locator('[data-first]')
    const first=Number(await jump.getAttribute('data-first'))
    await jump.focus()
    await p.keyboard.press('Enter')
    await p.waitForFunction(i=>{
     const track=document.querySelectorAll('section')[i].querySelector('audio')
     return !track.paused&&track.currentTime>0
    },i)
    await near(mixed,first)
    assert.equal(await p.evaluate(()=>[...document.querySelectorAll('audio')].filter(a=>!a.paused).length),1)
    const at=await mixed.evaluate(a=>a.currentTime)
    const toggle=s.getByRole('switch')
    if(delivery)await mixed.evaluate(a=>{a.muted=true;a.volume=.5})
    await toggle.focus()
    await p.keyboard.press('Space')
    assert.equal(await toggle.getAttribute('aria-checked'),'true')
    assert(await mixed.isHidden()&&await voice.isVisible())
    assert(await mixed.evaluate(a=>a.paused))
    if(delivery)assert(await voice.evaluate(a=>a.muted&&a.volume===.5))
    await near(voice,at)
    await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>!a.hidden&&!a.paused&&a.getAttribute('aria-label').includes('alone')))
    const action=s.locator('[data-action-at]')
    if(keys.length===3)assert.equal(await action.count(),1)
    if(await action.count()){
     assert((await action.getAttribute('aria-label')).startsWith('Play from the action'))
     const at=Number(await action.getAttribute('data-action-at'))
     assert(at>first)
     await action.focus()
     await p.keyboard.press('Enter')
     await near(voice,at)
    }
    await s.locator('summary').click()
    await fits()
    const jumps=await s.locator('[data-time]').all()
    assert.equal(jumps.length,vtt.length)
    for(const [j,button] of jumps.entries()){
     assert.equal(await button.evaluate(e=>e.lastChild.textContent),vtt[j].split('\n')[1].replaceAll('&amp;','&'))
     await button.click()
     await near(voice,Number(await button.getAttribute('data-time')))
    }
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-checked'),'false')
    assert.equal(await s.locator('[role=status]').innerText(),'')
    const downloads=await s.locator('a[download]').all()
    assert.equal(downloads.length,4)
    if(local){
     for(const link of downloads){
      const file=await link.getAttribute('download')
      const type=file.match(/(-voice\.m4a|\.(?:mp4|m4a|vtt))$/)[1]
      const data=await link.getAttribute('href')
      assert(data.startsWith('data:'))
      assert(Buffer.from(data.split(',')[1],'base64').equals(fs.readFileSync(base+type)))
     }
    }else{
     for(const link of downloads){
      const path=await link.getAttribute('href')
      const res=await p.request.get(host+path,{headers:{Range:'bytes=0-15'}})
      assert.equal(res.status(),206)
      assert.deepEqual(await res.body(),fs.readFileSync('data'+path).subarray(0,16))
     }
    }
   }
   // Starting the next sample without waiting for the previous play event
   // must hand off immediately, including when the user jumps back.
   const count=await p.evaluate(()=>{
    const starts=document.querySelectorAll('[data-first]')
    const counts=[]
    for(const button of [...starts,starts[0]]){
     button.click()
     counts.push([...document.querySelectorAll('audio')].filter(a=>!a.paused).length)
    }
    return counts
   })
   assert.deepEqual(count,Array(keys.length+1).fill(1))
   await p.waitForFunction(()=>!document.querySelector('audio').paused)
   if(!local){
    for(const path of ['input.json','bowl.json','bowl-voice.mp4','llamigos-voice.mp4','llamigos.json','../agent/review.json']){
     assert.equal((await p.request.get(host+'/sample/agent/'+path)).status(),404)
    }
    await p.screenshot({path:'.local/continuity/mobile.png',fullPage:true})
   }
   assert.deepEqual(errors,[])
   console.log(local?'Offline':'Hosted', keys.length,'clips, switches, time jumps, transcripts, keyboard and 320px layout passed')
   await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,500));process.exitCode=1})
