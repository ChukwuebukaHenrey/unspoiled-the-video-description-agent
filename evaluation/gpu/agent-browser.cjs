// Real local editor, media and request validation. Stub only model responses.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  const p=await browser.newPage()
  const url=new URL('/studio',process.env.APP_URL||'http://127.0.0.1:4317/').href
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(30000)
  const view={tool:'motion',first:'Receiver at her ear.',last:'Receiver on the base.',action:'She lowers the receiver.'}
  const supported={trace:'ok',steps:['limits','motion'],proposed:'KEEP',action:'KEEP',reason:'supported',
   inspections:[{...view,verdict:'YES'}]}
  const conflict={trace:'conflict',steps:['limits','motion'],proposed:'REWRITE',action:'REWRITE',reason:'conflict',
   inspections:[{...view,verdict:'NO'}]}
  let sent,reply=()=>conflict,visual='supported'
  const reviews=[]
  await p.route('**/review',route=>{
   reviews.push(route.request().postDataJSON().text)
   return route.fulfill({json:{status:visual}})
  })
  await p.route('**/agent',async route=>{
   sent=route.request().postDataJSON()
   await route.fulfill({json:await reply(sent)})
  })
  await p.goto(url)
  await p.waitForSelector('#ask-agent:enabled')
  await p.waitForSelector('#approve:enabled')
  assert.deepEqual(reviews,[await p.inputValue('#line')])
  assert.equal(await p.getAttribute('a[href="/comparison"]','target'),'_blank')
  await p.click('#ask-agent')
  await p.waitForSelector('#tool-list li')
  assert.deepEqual(await p.locator('#tool-list li').allTextContents(),['Checked protected names and available time','Examined changes across frames'])
  assert.deepEqual(await p.locator('#inspections dd').allTextContents(),[view.first,view.last,view.action])
  assert.match(await p.innerText('#inspections'),/Conflicts with draft/)
  assert(await p.isDisabled('#approve'))
  await p.check('#override')
  assert(await p.isEnabled('#approve'))
  const post=data=>p.request.post(new URL('/agent',url).href,{data})
  assert.equal((await post({...sent,text:'A different line.'})).status(),409)
  assert.equal((await post({...sent,id:'V7'})).status(),409)
  assert.equal((await post({...sent,trace:undefined})).status(),409)
  await p.fill('#line','A man looks down.')
  assert(await p.isHidden('#agent'))
  assert.equal(await p.locator('#inspections dd').count(),0)
  assert(await p.isDisabled('#approve'))
  // Fail each hard check independently. No rejected draft may reach /review.
  const blocked=(reason,action)=>({trace:'blocked',steps:['limits'],reason,action,proposed:'NOT_RUN',inspections:[]})
  const expectBlocked=async label=>{
   await p.waitForFunction(()=>document.querySelector('#visual-state').textContent==='CORRECTION NEEDED'&&
    !document.querySelector('#evidence').hidden)
   const failures=await p.locator('#results div:has(.bad)').allTextContents()
   assert.equal(failures.length,1)
   assert(failures[0].startsWith(label))
   assert.match(await p.innerText('#explanation'),/render again/)
   assert(await p.isHidden('#confirm'))
   assert(await p.isHidden('#apply'))
   assert(await p.isDisabled('#approve'))
  }
  reply=()=>blocked('identity','REDACT')
  await p.fill('#line','Peter turns.')
  await p.click('#render')
  await expectBlocked('Protected names')
  await p.waitForSelector('#ask-agent:enabled')
  await p.click('#ask-agent')
  await p.waitForSelector('#tool-list li')
  assert.equal(sent.text,'Peter turns.')
  assert.match(await p.innerText('#agent-message'),/before visual inspection/)
  assert.match(await p.textContent('#trace'),/No model call/)
  assert(await p.isHidden('#confirm'))
  assert(await p.isDisabled('#approve'))
  await p.fill('#line','A man walks slowly up the hill toward the camera.')
  await p.click('#render')
  await expectBlocked('Voice / window')
  await p.getByTitle('A brief kiss').click()
  await expectBlocked('Speech overlap')

  // Substitute a short unfinished line for live generation. Render it using
  // the regular endpoint, then verify the agent runs its preflight automatically.
  await p.getByTitle('Snowy terrace').click()
  await p.waitForSelector('#approve:enabled')
  assert.equal(reviews.length,2)
  await p.route('**/evaluate',async route=>{
   const body=route.request().postDataJSON()
   assert.equal(body.live,true)
   const response=await route.fetch({postData:{...body,live:false,text:'A man looks down'}})
   await route.fulfill({response})
  },{times:1})
  reply=()=>blocked('sentence','HOLD')
  await p.click('#generate')
  await expectBlocked('Ending')
  await p.waitForSelector('#tool-list li')
  assert.equal(sent.text,'A man looks down')
  assert.equal(reviews.length,2)

  // A second opinion cannot overrule the independent visual warning.
  visual='conflict'
  reply=()=>({...supported,steps:['limits','detail','motion'],inspections:[
   {...view,tool:'detail',verdict:'UNKNOWN',first:'<b>Unclear gaze</b>'},...supported.inspections]})
  await p.reload()
  await p.waitForSelector('#ask-agent:enabled')
  await p.click('#ask-agent')
  await p.waitForSelector('#tool-list li')
  assert.equal(await p.locator('#inspections section').count(),2)
  assert.equal(await p.locator('#inspections dd').first().innerText(),'<b>Unclear gaze</b>')
  assert.equal(await p.locator('#inspections b').count(),0)
  assert.match(await p.textContent('#agent-message'),/still requires your confirmation/)
  assert(await p.isDisabled('#approve'))
  await p.check('#override')
  await p.waitForSelector('#approve:enabled')

  // Missing evidence cannot clear a line, even if a model returns KEEP.
  visual='supported'
  reply=()=>({...supported,inspections:[]})
  await p.reload()
  await p.waitForSelector('#approve:enabled')
  await p.click('#ask-agent')
  await p.waitForFunction(()=>document.querySelector('#agent-message').textContent.includes('unavailable'))
  assert(await p.isDisabled('#approve'))
  assert(await p.isEnabled('#ask-agent'))
  reply=()=>({...supported,reason:'uncertain',action:'HOLD',proposed:'HOLD',inspections:[{...view,verdict:'UNKNOWN'}]})
  await p.click('#ask-agent')
  await p.waitForSelector('#inspections [data-verdict=UNKNOWN]')
  assert(await p.isDisabled('#approve'))
  assert(await p.isVisible('#confirm'))

  // A referred line needs a confirmed event AND verified descriptive details.
  const hybrid=(qualifiers,action)=>({...supported,action,proposed:action,
   steps:['limits','motion','wide','second_opinion'],inspections:[
    {...view,verdict:'UNKNOWN',screen:'NO'},
    {...view,tool:'wide',event:'YES',verdict:'UNKNOWN'},
    {...view,tool:'second_opinion',event:'YES',qualifiers,verdict:action==='KEEP'?'YES':'UNKNOWN'}]})
  reply=()=>hybrid('UNKNOWN','HOLD')
  await p.reload()
  await p.waitForSelector('#ask-agent:enabled')
  await p.click('#ask-agent')
  await p.waitForFunction(()=>document.querySelector('#agent-message').textContent.includes('descriptive details'))
  assert.match(await p.innerText('#inspections'),/9B · Second opinion/)
  assert.match(await p.innerText('#inspections'),/Unverified/)
  assert.match(await p.innerText('#tool-list'),/4B checked the whole shot/)
  assert(await p.isDisabled('#approve'))
  reply=()=>hybrid('UNKNOWN','KEEP')
  await p.reload()
  await p.waitForSelector('#ask-agent:enabled')
  await p.click('#ask-agent')
  await p.waitForFunction(()=>document.querySelector('#agent-message').textContent.includes('unavailable'))
  assert(await p.isDisabled('#approve'))
  reply=()=>({...hybrid('UNKNOWN','HOLD'),reason:'unavailable',inspections:[]})
  await p.click('#ask-agent')
  await p.waitForFunction(()=>document.querySelector('#agent-message').textContent.includes('9B is unavailable'))
  assert(await p.isEnabled('#ask-agent'))
  assert(await p.isDisabled('#approve'))
  const stillReview=screen=>{
   const r=hybrid('YES','KEEP')
   r.steps.splice(3,0,'detail')
   r.inspections[1]={...view,tool:'wide',scope:'STILL',sequence:'NO',verdict:'UNKNOWN'}
   r.inspections.splice(2,0,{...view,tool:'detail',screen,verdict:'UNKNOWN'})
   return r
  }
  reply=()=>stillReview('UNKNOWN')
  await p.click('#ask-agent')
  await p.waitForFunction(()=>document.querySelector('#agent-message').textContent.startsWith('Agent unavailable'))
  assert(await p.isDisabled('#approve'))
  reply=()=>stillReview('YES')
  await p.click('#ask-agent')
  await p.waitForSelector('#approve:enabled')
  assert.equal(await p.locator('#inspections section').count(),4)
  assert.match(await p.innerText('#inspections'),/Check a still detail/)

  // A slow response must neither resurrect a stale draft nor unlock approval.
  let release
  const deferred=new Promise(resolve=>{release=resolve})
  reply=()=>deferred
  await p.reload()
  await p.waitForSelector('#approve:enabled')
  const pending=p.waitForRequest('**/agent')
  await p.click('#ask-agent')
  await pending
  assert(await p.isDisabled('#approve'))
  assert(await p.isDisabled('#ask-agent'))
  await p.fill('#line','A replacement draft.')
  const finished=p.waitForResponse('**/agent')
  release(conflict)
  await (await finished).finished()
  await p.waitForFunction(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(true))))
  assert(await p.isHidden('#agent'))
  assert.equal(await p.textContent('#inspections'),'')
  assert(await p.isDisabled('#approve'))

  // The two phone drafts should hit the real render endpoint and request a
  // new model decision each time, leaving pre-existing approvals unchanged.
  const stored=JSON.stringify({V9:{text:'A previously approved line.',seconds:2}})
  await p.evaluate(data=>localStorage.setItem('unspoiled.charade.v1',data),stored)
  reply=req=>req.text==='She puts down the telephone receiver.'?supported:conflict
  await p.setViewportSize({width:360,height:800})
  const beforeDemo=reviews.length
  await p.goto(new URL(await p.getAttribute('#phone-demo','href'),url).href)
  await p.waitForSelector('#inspections [data-verdict=NO]')
  assert.equal(sent.id,'V9')
  assert.equal(sent.text,'Regina Lampert answers the phone.')
  const firstTrace=sent.trace
  assert(await p.isDisabled('#approve'))
  assert(await p.isHidden('#export'))
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.getByRole('button',{name:/puts down the telephone receiver/}).click()
  await p.waitForSelector('#inspections [data-verdict=YES]')
  assert.equal(sent.id,'V9')
  assert.equal(sent.text,'She puts down the telephone receiver.')
  assert.notEqual(sent.trace,firstTrace)
  await p.waitForSelector('#approve:enabled')
  await p.click('#approve')
  assert.match(await p.innerText('#message'),/demo only/)
  assert.equal(await p.evaluate(()=>localStorage.getItem('unspoiled.charade.v1')),stored)
  reply=()=>blocked('sentence','HOLD')
  await p.fill('#line','She turns away')
  await p.click('#render')
  await expectBlocked('Ending')
  await p.waitForSelector('#tool-list li')
  assert.equal(sent.text,'She turns away')
  assert.deepEqual(reviews.slice(beforeDemo),['Regina Lampert answers the phone.','She puts down the telephone receiver.'])
  assert.deepEqual(errors,[])
  console.log('Editor passed evidence, pending states, conflicts, all four hard stops, live preflight, stale requests and isolated phone demo checks.')
 }finally{await browser.close()}
})()
