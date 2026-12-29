// Start the local app on port 3000, then run node evaluation/accessibility/editor.cjs.
// The browser receives only synthetic project state and generated media.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {chromium,devices}=require('playwright')

const origin=new URL(process.env.APP_URL||'http://127.0.0.1:3000').origin
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname),'Use a loopback test server')
const project='a'.repeat(32),key='b'.repeat(32),base='/stories/'+project
const staticFiles=new Set(['/transfer-policy.js','/story','/story.js','/story.css','/style.css','/listen.css','/skydive.svg','/home/dm-sans.woff2'])
const events=[
 {index:0,begin:0,end:1.4,seen:0.25,line:'A light blinks.',priority:'main',decision:'PROPOSE',reason:'verified_fact'},
 {index:1,begin:1.4,end:4,seen:2.8,line:'The light moves to the right hand.',priority:'main',decision:'PROPOSE',
  reason:'verified_reach',steps:['compare_frames'],lead:{index:1,begin:1.4,end:2.8,seen:1.7,line:'A hand reaches.',priority:'detail'}}
]
const mix={key,mode:'standard',voice:'michael',count:1,extra:0,skipped:[]}
const media=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:size=160x90:rate=24',
 '-f','lavfi','-i','sine=frequency=440:sample_rate=22050','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',
 '-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])

async function check(browser,mobile){
 const context=await browser.newContext(mobile?devices['Pixel 7']:{viewport:{width:1280,height:850}})
 try{
  const page=await context.newPage(),errors=[],unexpected=[]
  page.setDefaultTimeout(12000)
  page.on('dialog',d=>{
   if(d.type()==='confirm'&&/^Send .* to the self-hosted server/.test(d.message()))return d.accept()
   if(page.listenerCount('dialog')===1)return d.dismiss()
  })
  page.on('pageerror',error=>errors.push(error.message))
  const ax=await context.newCDPSession(page)
  await ax.send('Accessibility.enable')
  let state={stage:'scan'},progressError=false,uploads=0,renders=0,exampleOpens=0
  let originalMediaUnavailable=false,mixMediaUnavailable=false
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),method=request.method(),path=url.pathname
   if(url.origin===origin){
    if(method==='GET'&&path==='/transfer-policy')return route.fulfill({json:{uploads:true}})
    if(method==='GET'&&staticFiles.has(path))return route.continue()
    if(method==='GET'&&path==='/stories/compute')return route.fulfill({json:{kaggle:true,samples:['telephone']}})
    if(method==='POST'&&path==='/stories'){
     assert.equal(request.headers()['x-unspoiled-upload'],'allow')
     uploads++
     assert.equal(request.headers()['x-compute'],undefined)
     assert.equal(request.headers()['x-policy'],encodeURIComponent(JSON.stringify({name:'',reveal:null})))
     return uploads===1?route.fulfill({status:422,json:{error:'Synthetic upload rejected.'}}):route.fulfill({json:{id:project}})
    }
    if(method==='POST'&&path==='/stories/example/telephone'){
     exampleOpens++
     state={stage:'ready',events,sample:true,example:'telephone'}
     return route.fulfill({json:{id:project}})
    }
    if(method==='GET'&&path===base){
     if(progressError)return route.fulfill({status:503,json:{error:'Synthetic progress error.'}})
     return route.fulfill({json:state})
    }
    if(method==='POST'&&path===base+'/render'){
     renders++
     assert.deepEqual(request.postDataJSON(),{rows:[{index:1,line:'A light moves.',seen:2.8,priority:'main',approved:true,phase:'handoff'}],mode:'standard',voice:'michael'})
     if(renders===1)return route.fulfill({status:400,json:{error:'Synthetic mix rejected.'}})
     state={stage:'render'}
     return route.fulfill({status:202,json:{}})
    }
    if(method==='GET'&&[base+'/film.mp4',base+'/'+key+'.mp4'].includes(path)){
     if(path===base+'/film.mp4'?originalMediaUnavailable:mixMediaUnavailable)return route.fulfill({status:503,body:''})
     return route.fulfill({body:media,contentType:'video/mp4'})
    }
   }
   unexpected.push(method+' '+url.origin+path)
   return route.abort()
  })

  async function activate(control){
   if(mobile){await control.tap();return}
   await control.focus()
   await page.keyboard.press('Enter')
  }
  const focus=selector=>page.waitForFunction(selector=>document.activeElement.matches(selector),selector)
  const text=(selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector).textContent===expected,{selector,expected})
  const playerButton=name=>page.getByRole('button',{name,exact:true})
  async function exercisePlayer(title,id){
   const button=page.locator('[aria-controls='+id+']'),video=page.locator('#'+id)
   assert(await button.evaluate(button=>button.nextElementSibling.nextElementSibling.id===button.getAttribute('aria-controls')))
   await activate(playerButton('Play '+title))
   await playerButton('Pause '+title).waitFor()
   assert(await button.evaluate(button=>document.activeElement===button))
   await page.waitForFunction(id=>document.getElementById(id).currentTime>0.05,id)
   await activate(playerButton('Pause '+title))
   await playerButton('Resume '+title).waitFor()
   assert(await video.evaluate(video=>video.paused))
   await activate(playerButton('Resume '+title))
   await playerButton('Pause '+title).waitFor()
   await video.evaluate(video=>{video.currentTime=video.duration-.15})
   await playerButton('Replay '+title).waitFor()
   assert(await video.evaluate(video=>video.ended))
   await activate(playerButton('Replay '+title))
   await playerButton('Pause '+title).waitFor()
   assert(await video.evaluate(video=>!video.paused&&video.currentTime<1))
   await page.waitForFunction(id=>document.getElementById(id).currentTime>0.05,id)
   await video.evaluate(video=>video.pause())
   await playerButton('Resume '+title).waitFor()
  }
  async function liveRegion(selector){
   const {root}=await ax.send('DOM.getDocument')
   const {nodeId}=await ax.send('DOM.querySelector',{nodeId:root.nodeId,selector})
   const {nodes}=await ax.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false})
   assert.equal(nodes[0].role.value,'status')
   assert.equal(nodes[0].properties.find(property=>property.name==='live').value.value,'polite')
   assert.equal(nodes[0].properties.find(property=>property.name==='atomic').value.value,true)
  }

  await page.goto(origin+'/story')
  await liveRegion('#status')
  const skip=page.getByRole('link',{name:'Skip to main content'})
  await page.keyboard.press('Tab')
  await focus('.skip')
  assert(await skip.isVisible())
  await page.keyboard.press('Enter')
  await focus('#story-main')
  const file=page.getByLabel('MP4 with sound', {exact:false})
  const submit=page.getByRole('button',{name:'Follow the action'})
  await file.setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('a file')})
  await activate(submit)
  await focus('#file')
  await text('#status','Choose a nonempty MP4 up to 40 MiB with audio.')
  assert.equal(uploads,0)
  await file.setInputFiles({name:'clip.mp4',mimeType:'video/mp4',buffer:media})
  await activate(submit)
  await text('#status','Synthetic upload rejected.')
  await focus('#upload-clip button')
  await activate(submit)
  await text('#status','Looking for movement…')
  await focus('#status')
  state={stage:'observe',current:0,total:events.length}
  await text('#status','Inspecting shot 1 of 2…')
  progressError=true
  const retry=page.getByRole('button',{name:'Check progress again'})
  await retry.waitFor()
  await text('#status','Could not check progress. Check again without reloading to keep your edits.')
  const failedRetry=page.waitForResponse(response=>new URL(response.url()).pathname===base&&response.status()===503)
  await activate(retry)
  await failedRetry
  await page.waitForFunction(()=>document.querySelector('#retry-progress').getAttribute('aria-disabled')!=='true')
  await focus('#retry-progress')
  progressError=false
  state={stage:'ready',events}
  await activate(retry)
  await focus('#review-title')
  await liveRegion('#message')
  await liveRegion('#playback-status')
  await liveRegion('#film-status')
  assert.equal(await playerButton('Play reviewed mix').count(),0)
  await exercisePlayer('original clip','film')
  const tree=await page.locator('#review').ariaSnapshot()
  assert.match(tree,/group "Shot 1, action 1"/)
  assert.match(tree,/textbox "Approach description, Shot 2, approach"/)
  assert.match(tree,/spinbutton "First visible \(seconds\), Shot 2, handoff"/)
  assert.match(tree,/combobox "Importance, Shot 2, handoff"/)
  assert.match(tree,/checkbox "I checked this line, Shot 2, handoff"/)

  const play=page.getByRole('button',{name:'Play shot 1',exact:true})
  await activate(play)
  await focus('#events .card:first-child .seek')
  await text('#playback-status','Playing shot 1.')
  const pause=page.getByRole('button',{name:'Pause shot 1',exact:true})
  await activate(pause)
  await text('#playback-status','Shot 1 paused.')
  await activate(play)
  await text('#playback-status','Shot 1 finished.')
  await focus('#events .card:first-child .seek')
  assert(await page.locator('#shot-preview').evaluate(video=>video.paused&&video.currentTime>=1.4))
  assert.equal(await page.locator('#shot-preview').getAttribute('aria-hidden'),'true')
  if(!mobile){
   await page.keyboard.press('Tab')
   await focus('#events .card:first-child .line')
  }

  await activate(page.getByRole('button',{name:'Add another action to shot 1'}))
  const extra=page.getByRole('textbox',{name:'Description, Shot 1, action 2'})
  assert(await extra.evaluate(input=>document.activeElement===input))
  await extra.fill('An unchecked draft')
  const handoff=page.getByRole('group',{name:'Shot 2, handoff'})
  const line=handoff.getByRole('textbox')
  const time=handoff.getByRole('spinbutton')
  const approved=handoff.getByRole('checkbox')
  assert.match(await line.getAttribute('aria-describedby'),/^side-check-/)
  await approved.check()
  await line.fill('No punctuation')
  assert.equal(await approved.isChecked(),false)
  await text('#message','Shot 2, handoff changed. Check the line again to include it.')
  await approved.check()
  const make=page.getByRole('button',{name:'Mix checked lines (1)',exact:true})
  await activate(make)
  await focus('.cue[data-phase=handoff] .line')
  assert.equal(await line.getAttribute('aria-invalid'),'true')
  assert.match(await line.getAttribute('aria-describedby'),/^line-error-/)
  await line.fill('A light moves.')
  await time.fill('1.1')
  await approved.check()
  await activate(make)
  await focus('.cue[data-phase=handoff] .seen')
  assert.equal(await time.getAttribute('aria-invalid'),'true')
  assert.match(await time.getAttribute('aria-describedby'),/^time-error-/)
  await time.fill('2.8')
  await approved.check()
  await page.getByRole('combobox',{name:'Mode',exact:true}).selectOption('standard')
  await page.getByRole('combobox',{name:'Voice',exact:true}).selectOption('michael')
  await activate(make)
  await text('#message','Synthetic mix rejected.')
  await focus('#make')
  await activate(make)
  await text('#message','Measuring speech and mixing descriptions…')
  assert(await make.isDisabled())
  await focus('#make')
  mixMediaUnavailable=true
  state={stage:'ready',events,output:mix}
  await focus('#mix-title')
  await text('#message','Mix complete. Results follow.')
  await liveRegion('#output-status')
  await text('#output-status','The reviewed mix could not play. Try again or use the download links.')
  mixMediaUnavailable=false
  await activate(playerButton('Retry reviewed mix'))
  await playerButton('Pause reviewed mix').waitFor()
  await text('#output-status','')
  await page.waitForFunction(()=>document.querySelector('#output').currentTime>0)
  await activate(playerButton('Pause reviewed mix'))
  await playerButton('Resume reviewed mix').waitFor()
  const output=page.getByLabel('Reviewed audio description')
  await output.evaluate(video=>{video.currentTime=0})
  await playerButton('Play reviewed mix').waitFor()
  await exercisePlayer('reviewed mix','output')
  for(const [name,type] of [['video','mp4'],['audio only','m4a'],['description text','vtt']]){
   const link=page.getByRole('link',{name:'Download '+name,exact:true})
   assert.equal(await link.getAttribute('download'),'Unspoiled-standard.'+type)
  }

  if(mobile){
   for(const target of await page.locator('#erase, .play-media, #review button, #review select, #review .confirm, #review summary, .downloads a').all()){
    const size=await target.boundingBox()
    assert(size&&size.height>=44&&size.width>=44,'Target is smaller than 44 by 44 CSS pixels')
   }
   await page.setViewportSize({width:320,height:740})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'The editor scrolls horizontally at 320 CSS pixels')
  }

  await activate(make)
  await text('#message','Measuring speech and mixing descriptions…')
  await playerButton('Resume reviewed mix').focus()
  state={stage:'ready',events,output:{...mix,key:null,count:0}}
  await text('#message','No lines fit. Try a shorter line or Extended mode.')
  await focus('#mix-title')
  assert.equal(await page.getByRole('button',{name:/reviewed mix/}).count(),0)
  assert(await page.locator('#output').evaluate(video=>video.paused&&!video.hasAttribute('src')))

  originalMediaUnavailable=true
  await page.goto(origin+'/story')
  await activate(page.getByRole('button',{name:'Elephants Dream'}))
  await focus('#review-title')
  assert.equal(exampleOpens,1)
  await text('#film-status','The original clip could not play. Try again.')
  originalMediaUnavailable=false
  await activate(playerButton('Retry original clip'))
  await playerButton('Pause original clip').waitFor()
  await text('#film-status','')
  await skip.focus()
  await page.keyboard.press('Enter')
  await focus('#story-main')
  assert.equal(new URL(page.url()).hash,'#'+project)
  assert.deepEqual(errors,[])
  assert.deepEqual(unexpected,[])
  console.log((mobile?'Pixel 7 touch emulation':'Desktop keyboard')+' passed upload, retry, review, playback, validation and mix checks.')
 }finally{await context.close()}
}

;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,
  args:['--force-renderer-accessibility']})
 try{
  await check(browser,false)
  await check(browser,true)
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
