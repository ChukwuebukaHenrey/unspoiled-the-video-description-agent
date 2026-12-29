// Browser accessibility, keyboard and mobile touch checks, not native screen reader tests.
// All model/render requests are fixtures; this test does not upload or write server data.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium,devices}=require('playwright')
const base=process.env.APP_URL||'http://127.0.0.1:3000'
const film=path.resolve(__dirname,'../../data/sample/agent/bowl.mp4')

const project='b'.repeat(32)
const manifest={hosted:false,voices:['heart'],defaultVoice:'heart',
 cues:Array.from({length:11},(_,i)=>({id:'C'+i,title:'Test scene '+(i+1),start:i*3,gap:2.35,takes:{short:'Test sentence number '+(i+1)+'.'}}))}
async function prepare(page){
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url())
  if(url.origin!==new URL(base).origin)return route.abort()
  if(url.pathname==='/transfer-policy')return route.fulfill({json:{uploads:true}})
  if(url.pathname==='/projects/'+project)return route.fulfill({json:manifest})
  if(url.pathname.endsWith('.jpg'))return route.fulfill({path:path.resolve(__dirname,'../../evaluation/evidence/holdout/A-0.jpg'),contentType:'image/jpeg'})
  if(request.method()!=='GET'){
   const body=request.postDataJSON()
   if(url.pathname==='/evaluate')return route.fulfill({json:{text:body.text,voice:body.voice,seconds:1,trace:'a'.repeat(32),checks:{identity:true,timing:true,dialogue:true,sentence:true}}})
   if(url.pathname==='/review')return route.fulfill({json:{status:'supported',tracked:true}})
   if(url.pathname==='/agent')return route.fulfill({json:{action:'KEEP',steps:['wide'],inspections:[{tool:'wide',verdict:'YES',event:'YES',qualifiers:'YES'}]}})
   throw Error('Unexpected write: '+request.method()+' '+url.pathname)
  }
  if(url.pathname.endsWith('.mp4'))return route.fulfill({path:film,contentType:'video/mp4'})
  return route.continue()
 })
 return errors
}

async function check(page,mobile){
 const errors=await prepare(page)
 const activate=(control,key='Enter')=>mobile?control.tap():control.press(key)
 await page.goto('/studio#'+project)
 const scenes=page.getByRole('group',{name:'Scene selector'}).getByRole('button')
 await scenes.first().waitFor()
 await page.getByRole('button',{name:'Play preview',exact:true}).waitFor()
 await page.waitForFunction(()=>!document.querySelector('#preview-play').disabled)
 assert.equal(await page.getByRole('button',{name:'Restart preview'}).count(),0)
 assert(await page.locator('#preview-play').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('video')) & Node.DOCUMENT_POSITION_FOLLOWING)))
 const tree=await page.locator('main').ariaSnapshot()
 assert.match(tree,/heading "Scenes 11"/,'Scenes heading must remain exposed on mobile')
 assert.match(tree,/Scene 01, Test scene 1, 2.35 seconds/)
 const client=await page.context().newCDPSession(page)
 const ax=await client.send('Accessibility.getFullAXTree')
 await client.detach()
 assert(ax.nodes.some(node=>!node.ignored&&node.name?.value==='Test scene 1, film excerpt with narration'),'Named video must be exposed in browser accessibility tree')
 for(let i=0;i<await scenes.count();i++)assert.match(await scenes.nth(i).getAttribute('aria-label'),new RegExp('Scene '+String(i+1).padStart(2,'0')+', '))
 if(!mobile){
  await page.locator('.skip').focus()
  await page.keyboard.press('Enter')
  assert(await page.locator('#line').evaluate(el=>el===document.activeElement))
 }
 await activate(scenes.nth(1),'Space')
 await page.waitForFunction(()=>!document.querySelector('#preview-play').disabled)
 assert.equal(await scenes.nth(1).getAttribute('aria-current'),'true')
 assert.equal(await page.locator('#scene').textContent(),'Test scene 2')
 if(!mobile)assert(await scenes.nth(1).evaluate(el=>el===document.activeElement))
 await activate(page.getByRole('button',{name:'Play preview',exact:true}),'Space')
 const pause=page.getByRole('button',{name:'Pause preview',exact:true})
 await pause.waitFor()
 await page.waitForFunction(()=>document.querySelector('video').currentTime>.2)
 await activate(pause,'Space')
 const resume=page.getByRole('button',{name:'Resume preview',exact:true})
 await resume.waitFor()
 assert(await page.locator('video').evaluate(el=>el.paused))
 if(!mobile)assert(await resume.evaluate(el=>el===document.activeElement))
 const pausedAt=await page.locator('video').evaluate(el=>el.currentTime)
 await activate(resume)
 await pause.waitFor()
 assert(await page.locator('video').evaluate(el=>el.currentTime)>=pausedAt)
 await activate(page.getByRole('button',{name:'Restart preview',exact:true}))
 assert(await page.locator('video').evaluate(el=>el.currentTime)<1)
 await activate(pause)
 const checks=page.getByRole('button',{name:'View checks',exact:true})
 await activate(checks)
 assert(await page.locator('#evidence').evaluate(el=>el===document.activeElement))
 const upload=page.getByRole('button',{name:/^Upload/})
 await activate(upload)
 assert(await page.getByRole('dialog',{name:'Upload video'}).isVisible())
 if(!mobile)await page.keyboard.press('Escape')
 else await page.getByRole('button',{name:'Close',exact:true}).tap()
 assert(await upload.evaluate(el=>el===document.activeElement))
 // Selecting the last scene with Next must not strand keyboard focus on a disabled button.
 await activate(scenes.nth(9))
 await activate(page.getByRole('button',{name:'Next scene',exact:true}))
 assert.equal(await scenes.last().getAttribute('aria-current'),'true')
 if(!mobile)assert(await scenes.last().evaluate(el=>el===document.activeElement))
 await page.waitForFunction(()=>!document.querySelector('#preview-play').disabled)
 await page.waitForFunction(()=>!document.querySelector('#approve').disabled)
 await activate(page.getByRole('button',{name:'Approve cue',exact:true}))
 assert.match(await scenes.last().getAttribute('aria-label'),/approved$/)
 await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
 const result=await page.evaluate(async()=>{
  const {violations,incomplete}=await axe.run({rules:{'label-content-name-mismatch':{enabled:true}}})
  return {violations:violations.map(({id,nodes})=>({id,targets:nodes.map(n=>n.target)})),incomplete:incomplete.map(({id})=>id)}
 })
 assert.deepEqual(result.violations,[])
 for(const width of mobile?[320,390]:[1280]){
  await page.setViewportSize({width,height:900})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow at '+width)
 }
 assert.deepEqual(errors,[])
 console.log(mobile?'Pixel 7 touch emulation:':'Desktop keyboard:', 'scene names, playback, focus, dialog and axe passed. Manual axe checks:',result.incomplete.join(', ')||'none')
}

async function checkTracking(page){
 await prepare(page)
 await page.goto('/studio#'+project)
 await page.reload()
 const toggle=page.getByRole('button',{name:'Tracking frames',exact:true})
 await toggle.waitFor()
 assert.equal(await toggle.getAttribute('aria-pressed'),'true')
 await toggle.press('Space')
 assert.equal(await toggle.getAttribute('aria-pressed'),'false')
 assert(await toggle.evaluate(el=>el===document.activeElement))
 assert.match(await page.locator('#samples img').first().getAttribute('alt'),/^Beginning of the selected cue$/)
 await toggle.press('Enter')
 assert.equal(await toggle.getAttribute('aria-pressed'),'true')
 assert.match(await page.locator('#samples img').first().getAttribute('alt'),/enhanced brightness/)
 console.log('Tracking frames toggle retains its name, pressed state and keyboard focus')
}

async function checkRetirement(page){
 await page.goto('/studio#telephone')
 await page.waitForFunction(()=>document.querySelector('#upload-info').textContent.length>0)
 assert.equal(await page.locator('.grid').isVisible(),false)
 for(const path of ['/examples/C1.mp4','/evidence/V9-0.jpg','/V1.jpg','/cues']){
  assert.equal((await page.request.get(path)).status(),404)
 }
 await page.goto('/comparison')
 await page.locator('#case').waitFor()
 assert.match(await page.locator('#frames').innerText(),/historical result only/i)
 await page.locator('#film').selectOption({label:'Tears of Steel'})
 await page.waitForFunction(()=>document.querySelectorAll('#frames img').length===3&&Array.from(document.querySelectorAll('#frames img')).every(i=>i.naturalWidth>0))
 console.log('Retired scenes unavailable, licensed comparison stills load')
}

;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
  const desktop=await browser.newPage({baseURL:base,viewport:{width:1280,height:900},reducedMotion:'reduce',bypassCSP:true})
  const mobile=await browser.newPage({...devices['Pixel 7'],baseURL:base,reducedMotion:'reduce',bypassCSP:true})
  for(const page of [desktop,mobile])page.setDefaultTimeout(15000)
  await check(desktop,false)
  await check(mobile,true)
  await checkTracking(desktop)
  await checkRetirement(mobile)
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
