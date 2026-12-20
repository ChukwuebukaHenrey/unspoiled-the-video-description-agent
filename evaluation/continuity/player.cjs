// Exercise the hosted player and the single-file download in headless Chromium.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const port=Number(process.env.PORT||4317)
const host='http://127.0.0.1:'+port
const urls=[host+'/agent-listen']
const delivery=process.argv.includes('--delivery')
const rechecks=process.argv.includes('--rechecks')
assert(!rechecks||delivery,'--rechecks requires --delivery')
const originals=['bowl','telephone']
if(delivery||process.argv.includes('--movement'))originals.push('meadow')
if(delivery)originals.push('llamigos')
const retries=['short','grip']
const installed=retries.filter(key=>fs.existsSync('data/sample/agent/'+key+'.vtt'))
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
   // Managed Chromium blocks file navigation. Load the single HTML document
   // in a blank page with network requests blocked, then check the media.
   if(local)await p.setContent(fs.readFileSync(url,'utf8'),{waitUntil:'domcontentloaded',timeout:90000})
   else await p.goto(url)
   await p.waitForFunction(()=>[...document.querySelectorAll('audio')].every(e=>e.readyState>=1),null,{timeout:60000})
   // Record each seek as the control's click bubbles. On a busy laptop the
   // audio may advance substantially before the next Playwright command.
   await p.evaluate(()=>{
    document.addEventListener('click',event=>{
     const button=event.target.closest('section button')
     if(!button)return
     const section=button.closest('section')
     const current=section.querySelector('audio:not([hidden])')
     const previous=section.querySelector('audio[hidden]')
     window.lastSeek={current,time:current.currentTime,previous:previous.currentTime,playing:!current.paused}
    })
   })
   const sections=await p.locator('section').all()
   const ids=await p.locator('section h2').evaluateAll(headings=>headings.map(h=>h.id))
   // A six-scene hosted page can coexist with the original four-scene file.
   // With --rechecks both players must include every completed retry.
   const extra=delivery?retries.filter(k=>ids.includes(k)):[]
   if(rechecks)assert.deepEqual(extra,installed)
   const keys=originals.concat(extra)
   assert.deepEqual(ids,keys)
   assert.equal(sections.length,keys.length)
   assert.equal(await p.locator('audio').count(),keys.length*2)
   if(delivery){
    assert.equal(await p.locator('nav a').count(),keys.length)
    assert.match(await p.locator('nav a[href="#llamigos"]').innerText(),/errors/)
    const warning=sections[3].locator('#first-pass')
    assert(await warning.isVisible())
    assert.match(await warning.innerText(),/Inaccurate first pass on a new film[.][\s\S]*misidentifies an animal and misses several actions/)
    assert.equal(await sections[3].locator('audio[aria-describedby="first-pass"]').count(),2)
    const client=await p.context().newCDPSession(p)
    const {nodes}=await client.send('Accessibility.getFullAXTree')
    await client.detach()
    const description=title=>nodes.find(n=>n.role.value==='Audio'&&n.name?.value===title+', film with descriptions')?.description?.value
    assert.match(description('Llamigos'),/Inaccurate first pass/)
    for(const key of extra){
     const retry=sections[keys.indexOf(key)]
     const title=await retry.locator('h2').innerText()
     assert.match(title,/replay/i)
     const note=retry.locator('.retry-note')
     assert(await note.isVisible())
     const text=/Unedited retry[.] The agent reused observations/
     assert.match(await note.innerText(),text)
     assert.match(description(title),text)
     assert.equal(await retry.locator('audio[aria-describedby="'+key+'-retry"]').count(),2)
    }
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
    const near=async(el,t)=>{
     const result=await el.evaluate(a=>({
      active:window.lastSeek.current===a,at:window.lastSeek.time,previous:window.lastSeek.previous,
      now:a.currentTime,playing:window.lastSeek.playing
     }))
     const expected=t??result.previous
     const info=[local?'Offline':'Hosted',key,'expected',expected,'observed',JSON.stringify(result)].join(' ')
     assert(result.active&&result.playing,info)
     assert(Math.abs(result.at-expected)<(t===undefined ? .05 : .3),info)
    }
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
    const toggle=s.getByRole('switch')
    if(delivery)await mixed.evaluate(a=>{a.muted=true;a.volume=.5})
    await toggle.focus()
    await p.keyboard.press('Space')
    assert.equal(await toggle.getAttribute('aria-checked'),'true')
    assert(await mixed.isHidden()&&await voice.isVisible())
    assert(await mixed.evaluate(a=>a.paused))
    if(delivery)assert(await voice.evaluate(a=>a.muted&&a.volume===.5))
    await near(voice)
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
     const seconds=vtt[j].split(' ')[0].split(':').reduce((s,t)=>s*60+Number(t),0)
     assert(Math.abs(Number(await button.getAttribute('data-time'))-seconds)<.001)
     await button.click()
     await near(voice,Number(await button.getAttribute('data-time')))
    }
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-checked'),'false')
    assert.equal(await s.locator('[role=status]').innerText(),'')
    const downloads=await s.locator('a[download]').all()
    assert.equal(downloads.length,4)
    if(delivery)assert.deepEqual(await s.locator('a[download]').evaluateAll(links=>links.map(a=>a.download)),
     ['.m4a','-voice.m4a','.mp4','.vtt'].map(suffix=>'Unspoiled-'+key+'-delivery'+suffix))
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
      if(retries.includes(key)){
       assert(path.startsWith('/sample/agent/'+key))
       const full=await p.request.get(host+path)
       assert.equal(full.status(),200)
       assert((await full.body()).equals(fs.readFileSync('data'+path)))
      }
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
    for(const path of ['input.json','bowl.json','bowl-voice.mp4','llamigos-voice.mp4','llamigos.json','../agent/review.json','short.json','grip-voice.mp4','summary.json','provenance.json']){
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
