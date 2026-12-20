// Browser accessibility and input regression checks. The mobile context
// emulates a Pixel 7; the test does not run a system screen reader.
const assert=require('node:assert/strict')
const {chromium,devices}=require('playwright')

const base=process.env.APP_URL||'http://127.0.0.1:3000'
const scenes=['By the fire','The telephone','In the meadow','Llamigos','Short clip replay','Llamigos replay']

async function tree(page){
 const client=await page.context().newCDPSession(page)
 try{
  const {nodes}=await client.send('Accessibility.getFullAXTree')
  return nodes.filter(node=>!node.ignored)
 }finally{await client.detach()}
}

async function checkPlayer(page,mobile){
 const activate=(control,key='Enter')=>mobile?control.tap():control.press(key)
 const region=title=>page.getByRole('region',{name:title,exact:true})
 const button=(title,label)=>region(title).getByRole('button',{name:label+', '+title,exact:true})
 const audio=scene=>scene.locator('audio:not([hidden])')
 const time=scene=>audio(scene).evaluate(player=>player.currentTime)
 await page.goto('/agent-listen')
 await page.waitForFunction(()=>[...document.querySelectorAll('audio')].every(player=>player.readyState>=1))
 assert(await page.locator('audio').evaluateAll(players=>players.every(player=>player.paused)))
 const nodes=await tree(page)
 for(const title of scenes){
  const name='Play from beginning, '+title
  const control=nodes.find(node=>node.role.value==='button'&&node.name?.value===name)
  assert(control,'Missing button in browser accessibility tree: '+name)
  if(title==='Llamigos')assert.match(control.description?.value,/Inaccurate first pass/)
  if(title.includes('replay'))assert.match(control.description?.value,/Unedited retry/)
 }
 assert.equal(nodes.filter(node=>node.role.value==='Audio').length,scenes.length)
 assert(!nodes.some(node=>node.name?.value?.startsWith('Restart from beginning')),'Restart exposed before playback')
 const jumps=await page.locator('[data-action-at]').allTextContents()
 for(const jump of jumps)assert(nodes.some(node=>node.role.value==='button'&&node.name?.value?.startsWith(jump+', ')))
 assert(!nodes.some(node=>node.name?.value?.includes('A hand releases a staff')),'Closed transcript exposed a spoken line')
 const bowl=region(scenes[0])
 await activate(page.getByRole('link',{name:scenes[0],exact:true}))
 assert.equal(new URL(page.url()).hash,'#bowl')
 if(!mobile){
  assert(await page.locator('#bowl').evaluate(heading=>heading===document.activeElement))
  await page.keyboard.press('Tab')
  assert(await button(scenes[0],'Play from beginning').evaluate(control=>control===document.activeElement))
  await page.keyboard.press('Space')
 }else await activate(button(scenes[0],'Play from beginning'))
 await button(scenes[0],'Pause').waitFor()
 assert(await time(bowl)<2,'Playback skipped the beginning')
 await page.waitForFunction(()=>document.querySelector('#bowl').closest('section').querySelector('audio').currentTime>.2)
 await activate(button(scenes[0],'Pause'),'Space')
 const resume=button(scenes[0],'Resume')
 await resume.waitFor()
 const restart=button(scenes[0],'Restart from beginning')
 assert(await restart.isVisible())
 let pausedAt=await time(bowl)
 assert(await audio(bowl).evaluate(player=>player.paused))
 if(!mobile)assert(await resume.evaluate(control=>control===document.activeElement))
 await activate(resume)
 await button(scenes[0],'Pause').waitFor()
 assert(await time(bowl)>=pausedAt,'Resume reset playback')

 const toggle=bowl.getByRole('switch',{name:'Voice only, '+scenes[0]})
 const beforeSwitch=await time(bowl)
 await activate(toggle,'Space')
 assert.equal(await toggle.getAttribute('aria-checked'),'true')
 assert(await audio(bowl).evaluate(player=>!player.paused&&player.getAttribute('aria-label').endsWith('narration alone')))
 assert(Math.abs(await time(bowl)-beforeSwitch)<.75,'Voice switch moved playback')
 if(!mobile)assert(await toggle.evaluate(control=>control===document.activeElement))
 const voiceTree=await tree(page)
 assert(voiceTree.some(node=>node.role.value==='Audio'&&node.name?.value==='By the fire, narration alone'))
 assert(!voiceTree.some(node=>node.role.value==='Audio'&&node.name?.value==='By the fire, film with descriptions'))
 await activate(button(scenes[0],'Pause'))
 pausedAt=await time(bowl)
 await activate(toggle,'Space')
 assert.equal(await toggle.getAttribute('aria-checked'),'false')
 await resume.waitFor()
 assert(await audio(bowl).evaluate(player=>player.paused))
 assert(Math.abs(await time(bowl)-pausedAt)<.1)

 await activate(button(scenes[0],'Play from first line'))
 assert(await time(bowl)>9)
 await activate(restart)
 assert(await time(bowl)<2,'Restart retained the first-line offset')
 if(!mobile){
  assert(await restart.evaluate(control=>control===document.activeElement))
  await audio(bowl).evaluate(player=>{player.currentTime=player.duration-.15})
  await button(scenes[0],'Play from beginning').waitFor()
  assert(await restart.evaluate(control=>control===document.activeElement))
  await page.keyboard.press('Tab')
  assert(await bowl.locator('[data-action-at]').evaluate(control=>control===document.activeElement))
  assert(await bowl.locator('[data-restart]').isHidden())
 }
 for(const title of scenes.slice(1)){
  await activate(button(title,'Play from beginning'))
  await button(title,'Pause').waitFor()
  assert(await time(region(title))<2)
  assert.equal(await page.locator('audio').evaluateAll(players=>players.filter(player=>!player.paused).length),1)
 }
 const last=region(scenes.at(-1))
 await audio(last).evaluate(player=>{player.currentTime=player.duration-.15})
 await button(scenes.at(-1),'Play from beginning').waitFor()
 assert(await last.locator('[data-restart]').isHidden())
 await activate(button(scenes.at(-1),'Play from beginning'))
 assert(await time(last)<2,'Finished scene did not replay from zero')
 await activate(button(scenes.at(-1),'Pause'))

 // Opening a transcript is optional and its lines still play from their cue.
 await activate(bowl.locator('summary'))
 await bowl.getByRole('button',{name:/A hand releases a staff/}).waitFor()
 await activate(bowl.getByRole('button',{name:/A hand releases a staff/}))
 assert(await time(bowl)>9)
 await audio(bowl).evaluate(player=>player.pause())
 await resume.waitFor()
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:860})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow at '+width+'px')
  const small=await page.locator('nav a, .scenes button, .scenes summary, .save a').evaluateAll(controls=>controls.filter(control=>{
   const rect=control.getBoundingClientRect()
   return rect.height>0&&(rect.height<47.9||rect.width<47.9)
  }).map(control=>control.textContent))
  assert.deepEqual(small,[],'Controls must have 48-by-48px touch targets')
 }
 console.log(mobile?'Pixel 7 touch emulation':'Desktop keyboard','scene navigation, accessibility names, playback, voice switching and touch targets passed')
}

async function checkRecovery(page){
 let blocked=true
 await page.route('**/sample/agent/bowl.m4a',route=>blocked?route.abort():route.continue())
 const bowl=page.getByRole('region',{name:'By the fire',exact:true})
 const status=bowl.getByRole('status')
 const retry=bowl.getByRole('button',{name:'Retry playback, By the fire'})
 await page.goto('/agent-listen')
 await retry.waitFor()
 assert(await bowl.locator('[data-restart]').isHidden())
 assert.match(await status.textContent(),/Audio unavailable.*Retry playback.*Voice only on.*download the mix/)
 const nodes=await tree(page)
 assert(nodes.some(node=>node.role.value==='status'&&node.properties?.some(prop=>prop.name==='live'&&prop.value.value==='polite')))
 blocked=false
 await retry.press('Enter')
 const pause=bowl.getByRole('button',{name:'Pause, By the fire',exact:true})
 await pause.waitFor()
 await page.waitForFunction(()=>document.querySelector('audio').currentTime>.2)
 assert.equal(await status.textContent(),'')
 assert(await pause.evaluate(control=>control===document.activeElement))
 assert(await bowl.locator('[data-restart]').isVisible())
 blocked=true
 await bowl.locator('audio:not([hidden])').evaluate(player=>player.load())
 await retry.waitFor()
 assert(await bowl.locator('[data-restart]').isHidden())
 await bowl.getByRole('switch').press('Space')
 assert.equal(await status.textContent(),'')
 assert(await bowl.locator('audio:not([hidden])').evaluate(player=>player.paused))
 await bowl.getByRole('button',{name:'Play from beginning, By the fire',exact:true}).press('Enter')
 await pause.waitFor()
 await page.waitForFunction(()=>document.querySelector('audio[src$="bowl-voice.m4a"]').currentTime>.2)
 assert.equal(await status.textContent(),'')
 console.log('Unavailable mix announced and recovered through direct retry and the narration track')
}

;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  const desktop=await browser.newPage({baseURL:base,viewport:{width:1280,height:860},reducedMotion:'reduce'})
  const mobile=await browser.newPage({...devices['Pixel 7'],baseURL:base,reducedMotion:'reduce'})
  for(const page of [desktop,mobile])page.setDefaultTimeout(15000)
  await checkPlayer(desktop,false)
  await checkPlayer(mobile,true)
  await checkRecovery(desktop)
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
