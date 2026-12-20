// NODE_PATH=/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules APP_URL=http://127.0.0.1:3000 node evaluation/next/listen-browser.cjs
// Pass --offline-only to test just the self-contained listener without a server.
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const url=new URL('/listen-check',process.env.APP_URL||'http://127.0.0.1:3000')
const offline='/workspace/Unspoiled-agent-check.html'
const file=fs.existsSync(offline)?fs.readFileSync(offline,'utf8'):null

async function fit(page,label){
 const ok=await page.evaluate(()=>{
  if(document.documentElement.scrollWidth>innerWidth)return false
  return [...document.querySelectorAll('audio,summary')].every(el=>{
   const rect=el.getBoundingClientRect()
   return !rect.width||(rect.left>=-.5&&rect.right<=innerWidth+.5)
  })
 })
 assert(ok,label+' has horizontal overflow or a clipped player')
}

async function checkDetails(page,label){
 const summaries=await page.locator('details > summary').all()
 assert(summaries.length>=2,label+' needs listening notes and film credits')
 const text=await page.locator('details > summary').allInnerTexts()
 assert.match(text.join(' '),/narration|notes|timing|transcript|description|after listening/i)
 assert.match(text.join(' '),/credit|licen[sc]e/i)
 for(const summary of summaries){
  assert(await summary.isVisible(),label+' has a hidden disclosure')
  assert(await summary.evaluate(el=>!el.parentElement.open&&el.tabIndex>=0),'Keep notes hidden until requested')
  await summary.focus()
  await page.keyboard.press('Enter')
  const contents=await summary.evaluate(el=>el.parentElement.open&&el.parentElement.innerText.slice(el.innerText.length).trim())
  assert(contents&&contents.length>10,label+' has an empty or inaccessible disclosure')
  if(/credit|licen[sc]e/i.test(await summary.innerText()))assert.match(contents,/CC BY|Creative Commons/i)
  await fit(page,label)
  await page.keyboard.press('Space')
  assert(await summary.evaluate(el=>!el.parentElement.open&&document.activeElement===el),'Disclosure must close without losing focus')
 }
}

async function checkPlayers(page,local,label){
 const players=await page.locator('audio').all()
 const gpuCount=players.length-(local?2:0)
 assert(gpuCount>=0&&gpuCount<=3,label+' has an unexpected player count')
 const client=await page.context().newCDPSession(page)
 const {nodes}=await client.send('Accessibility.getFullAXTree')
 await client.detach()
 const names=nodes.filter(n=>!n.ignored&&n.role.value==='Audio').map(n=>n.name?.value)
 assert.equal(names.length,players.length,label+' has a player missing from the accessibility tree')
 const groups=names.map(name=>{
  const match=/\b(GPU [123]|Replay [12])\b/i.exec(name||'')
  assert(match,label+' has an unlabeled or unexpected player')
  return match[1].toLowerCase()
 })
 assert.equal(new Set(groups).size,players.length,'A track has been duplicated')
 assert.equal(groups.filter(t=>t.startsWith('replay')).length,local?2:0)
 const cards=await page.locator('article').evaluateAll(elements=>elements.map(article=>({
  heading:article.querySelector('h3')?.firstChild?.textContent.trim(),
  count:article.querySelectorAll('audio').length,note:article.querySelector('p')?.textContent
 })))
 assert.deepEqual(cards.map(card=>card.heading),['GPU 1','GPU 2','GPU 3',...(local?['Replay 1','Replay 2']:[])])
 assert.deepEqual(names,cards.filter(card=>card.count===1).map(card=>card.heading),label+' mismatched track labels')
 for(const card of cards)if(!card.count)assert.match(card.note||'',/no (spoken|listening|result|recording)|unavailable/i)
 const visible=await page.locator('body').innerText()
 assert.doesNotMatch(visible,/Elephants Dream|Llamigos|Sprite Fright|Sintel/i,'The initial page reveals a film title')
 assert(await page.evaluate(()=>[...document.querySelectorAll('audio')].every(a=>a.controls&&a.paused&&!a.autoplay)))
 // Visit the first player again to exercise reverse selection as well.
 const order=players.map((_,i)=>i)
 if(players.length>1)order.push(0)
 for(const i of order){
  const player=players[i]
  assert(await player.isVisible())
  await player.evaluate(async el=>{
   el.currentTime=0
   await el.play()
  })
  await page.waitForFunction(index=>{
   const a=document.querySelectorAll('audio')[index]
   return !a.paused&&a.currentTime>0&&Number.isFinite(a.duration)&&a.duration>0&&!a.error
  },i)
  const {seconds,duration}=await player.evaluate(el=>({
   seconds:parseFloat(el.closest('article').querySelector('h3 span')?.textContent),duration:el.duration
  }))
  assert(Math.abs(duration-seconds)<.15,label+' mismatched duration for '+names[i])
  const active=await page.evaluate(()=>[...document.querySelectorAll('audio')].flatMap((a,index)=>a.paused?[]:[index]))
  assert.deepEqual(active,[i],label+' overlaps narration tracks')
 }
 await page.evaluate(()=>document.querySelectorAll('audio').forEach(a=>a.pause()))
 return names
}

async function check(browser,local,width){
 const label=(local?'Standalone':'Hosted')+' '+width+'px'
 const mobile=width===320
 const page=await browser.newPage({viewport:{width,height:mobile?640:820},isMobile:mobile,hasTouch:mobile,
  serviceWorkers:'block',reducedMotion:'reduce'})
 page.setDefaultTimeout(15000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message.slice(0,160)))
 page.on('console',msg=>{
  if(msg.type()==='error'||/content security policy|refused to (execute|load)|securityerror/i.test(msg.text()))
   errors.push(msg.text().slice(0,160))
 })
 page.on('response',response=>{if(response.status()>=400)errors.push('Unexpected HTTP '+response.status())})
 await page.route('**/*',route=>{
  const req=route.request(),target=new URL(req.url())
  if(target.protocol==='data:'||target.protocol==='blob:')return route.continue()
  if(!local&&target.origin===url.origin&&req.method()==='GET')return route.continue()
  errors.push('Unexpected '+req.method()+' to '+target.origin)
  return route.abort()
 })
 try{
  // Browser policy can block file:// navigation. No HTTP requests are
  // allowed while loading or playing the single HTML document.
  if(local)await page.setContent(file,{waitUntil:'domcontentloaded',timeout:60000})
  else{
   const response=await page.goto(url.href,{waitUntil:'domcontentloaded'})
   assert(response?.ok(),label+' could not open /listen-check')
  }
  await page.locator('h1').first().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await fit(page,label)
  const names=await checkPlayers(page,local,label)
  await checkDetails(page,label)
  assert.deepEqual(errors,[],label+' triggered errors or unexpected requests')
  console.log(label,'passed',names.join(', ')||'no available recordings')
 }finally{await page.close()}
}

;(async()=>{
 const only=process.argv.includes('--offline-only')
 if(only)assert(file,'Standalone listener unavailable')
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  for(const width of [320,1280]){
   if(!only)await check(browser,false,width)
   if(file)await check(browser,true,width)
  }
  if(!file)console.log('Standalone listener missing, skipped')
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
