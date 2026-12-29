// Run from the repository root. Serve the real upload UI from disk with
// synthetic API responses. No request can reach the workspace or a GPU.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const origin='https://story.invalid',job='a'.repeat(32),project='/stories/'+job
const assets=new Set(['/transfer-policy.js','/story.js','/style.css','/listen.css','/story.css','/skydive.svg','/home/dm-sans.woff2'])
const file=name=>({name:name+'.mp4',mimeType:'video/mp4',buffer:Buffer.from('intercepted')})

async function check(browser,width){
 const page=await browser.newPage({viewport:{width,height:660},isMobile:width<400,serviceWorkers:'block'})
 page.setDefaultTimeout(9000)
 const errors=[],uploads=[],archives=[],examples=[]
 let feature=false,stage='gpu_prepare',accept=false,deletes=0,offline=false
 let samples=[],sample=false,example,receipt,checks=0,traceDelivery
 page.on('dialog',d=>{
   if(d.type()==='confirm'&&/^Send .* to the self-hosted server/.test(d.message()))return d.accept()
   // The existing project deletion assertion owns the other dialog.
  })
  page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  const req=r.request(),url=new URL(req.url()),path=url.pathname
  if(url.origin===origin){
   if(req.method()==='GET'){
    if(path==='/transfer-policy')return r.fulfill({json:{uploads:true}})
    if(path==='/story')return r.fulfill({path:'public/story.html'})
    if(assets.has(path))return r.fulfill({path:'public'+path})
    if(path==='/stories/compute')return feature===null?r.abort():r.fulfill({json:{kaggle:feature,samples}})
    if(path===project+'/film.mp4')return r.fulfill({path:'data/sample/original.mp4',contentType:'video/mp4'})
    if(path===project){
     checks++
     return r.fulfill({json:{stage,compute:sample?'saved':'kaggle',receipt,sample,example,traceDelivery,error:stage==='failed'?'Kaggle could not complete the analysis.':undefined,
      events:[{decision:'PROPOSE',reason:'verified_reach',index:0,priority:'main',begin:0,end:2,seen:.6,line:'A person reaches for a berry.'}]}})
    }
   }
   if(path==='/stories'&&req.method()==='POST'){
    assert.equal(req.headers()['x-unspoiled-upload'],'allow')
    uploads.push(req.headers())
    if(offline)return r.abort()
    return r.fulfill(accept?{status:202,json:{id:job}}:{status:422,json:{error:'Choose a shorter clip.'}})
   }
   if(path===project&&req.method()==='DELETE'){deletes++;return r.fulfill({json:{}})}
   if(path===project+'/result'&&req.method()==='POST'){
    archives.push({type:req.headers()['content-type'],body:req.postData()})
    if(archives.length===1)return r.fulfill({status:422,json:{error:'The result ZIP does not match this run.'}})
    stage='ready'
    return r.fulfill({status:202,body:''})
   }
   if(path.startsWith('/stories/example/')&&req.method()==='POST'){
    examples.push({path,type:req.headers()['content-type'],body:req.postData(),compute:req.headers()['x-compute']})
    sample=true
    example=path.split('/').at(-1)
    return r.fulfill({status:201,json:{id:job}})
   }
  }
  errors.push('Unexpected request '+req.url())
  return r.abort()
 })
 const gpu=page.locator('#gpu'),send=page.locator('#upload-clip button'),choose=page.locator('#file')
 const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 const post=async()=>{
  const sent=page.waitForResponse(r=>r.url()===origin+'/stories')
  await send.press('Enter')
  await sent
  if(!accept)await page.waitForFunction(()=>!document.querySelector('#upload-clip button').disabled)
  return uploads.at(-1)['x-compute']
 }
 for(feature of [false,'true',null]){
  await page.goto(origin+'/story',{waitUntil:'networkidle'})
  assert(await gpu.isHidden())
  assert(await page.locator('#samples').isHidden())
  await choose.setInputFiles(file('local'))
  assert.equal(await post(),undefined)
 }
 feature=true
 await page.reload()
 await gpu.waitFor()
 assert(await gpu.isDisabled())
 await choose.setInputFiles(file('first'))
 assert(!await gpu.isChecked())
 assert.equal(await post(),undefined)
 const help=await page.locator('#gpu-help').textContent()
 for(const phrase of ['permission','sound','protected name','GitHub','Kaggle','remain','free GPU','minutes'])assert(help.includes(phrase))
 assert.equal(await gpu.getAttribute('aria-describedby'),'gpu-help')
 await gpu.press('Space')
 assert(await gpu.isChecked())
 await choose.setInputFiles(file('second'))
 assert(!await gpu.isChecked())
 await gpu.press('Space')
 await fits()
 assert.equal(await post(),'kaggle')
 assert(!await gpu.isChecked())
 assert.match(await page.locator('#status').innerText(),/Select Kaggle again/)
 offline=true
 await gpu.press('Space')
 await send.press('Enter')
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('may already be running'))
 assert(!await gpu.isChecked())
 offline=false
 await gpu.press('Space')
 accept=true
 assert.equal(await post(),'kaggle')
 await page.waitForURL(origin+'/story#'+job)
 for(const [name,message] of Object.entries({
  gpu_prepare:'Preparing the clip',gpu_queue:'Requesting a private',gpu_collect:'Waiting for Kaggle',
  gpu_verify:'Checking the clip',failed:'Kaggle could not',ready:'Review the suggestions'
 })){
  stage=name
  await page.reload()
  await page.waitForFunction(m=>document.querySelector('#status').textContent.startsWith(m),message)
  assert(await page.locator('#remote-note').isVisible())
  assert.equal(await page.locator('#erase').getAttribute('aria-describedby'),'remote-note')
  await fits()
 }
 // The download target must be a fixed private repository path. An
 // untrusted URL or incomplete receipt must never surface as a link.
 const link=page.locator('#receipt-link'),archive=page.locator('#archive'),submit=page.locator('#receipt-form button')
 stage='gpu_result'
 receipt={run:12,artifact:'3/../../foo',url:'https://invalid.example'}
 await page.reload()
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Kaggle finished'))
 assert(await link.isHidden())
 assert.equal(await link.getAttribute('href'),null)
 receipt={run:12345678910,artifact:3245678910,url:'https://invalid.example'}
 await page.reload()
 await link.waitFor()
 assert.equal(await link.getAttribute('href'),'https://github.com/ChukwuebukaHenrey/unspoiled-gpu/actions/runs/12345678910/artifacts/3245678910')
 assert.equal(await link.getAttribute('target'),'_blank')
 assert.deepEqual((await link.getAttribute('rel')).split(' ').sort(),['noopener','noreferrer'])
 await fits()
 const zip=buffer=>({name:'unspoiled-gpu.zip',mimeType:'application/zip',buffer})
 await archive.setInputFiles(zip(Buffer.alloc(4500001)))
 await submit.press('Enter')
 assert.match(await page.locator('#receipt-message').innerText(),/4.5 MB/)
 assert.equal(archives.length,0)
 await archive.setInputFiles(zip(Buffer.from('wrong')))
 await submit.press('Enter')
 await page.waitForFunction(()=>document.querySelector('#receipt-message').textContent.includes('does not match'))
 const count=checks
 await page.waitForResponse(r=>r.url()===origin+project)
 assert(checks>count)
 assert.equal(await archive.evaluate(a=>a.files[0].name),'unspoiled-gpu.zip')
 assert(await submit.isEnabled())
 assert.match(await page.locator('#receipt-message').innerText(),/does not match/)
 await archive.setInputFiles(zip(Buffer.from('matching')))
 await submit.press('Enter')
 await page.locator('#review').waitFor()
 assert(await link.isHidden())
 assert.equal(await link.getAttribute('href'),null)
 assert.deepEqual(archives,[{type:'application/zip',body:'wrong'},{type:'application/zip',body:'matching'}])
 assert.match(await page.locator('#events .action').innerText(),/who reaches/)
 assert(await page.locator('#make').isDisabled())
 for(const [value,text] of [['incomplete','may be missing from Sentry'],['local','Local timing only']]){
  traceDelivery=value
  await page.reload()
  await page.locator('#review').waitFor()
  await page.locator('#trace-details summary').press('Enter')
  assert((await page.locator('#trace-delivery').innerText()).includes(text))
 }
 let warning=''
 page.once('dialog',async d=>{warning=d.message();await d.accept()})
 await page.locator('#erase').press('Enter')
 await page.waitForURL(origin+'/story')
 await gpu.waitFor()
 assert(!await gpu.isChecked())
 assert.match(warning,/will not cancel a submitted Kaggle job/)
 assert.equal(deletes,1)
 // Previously saved drafts remain available when starting a new GPU is
 // disabled. The example endpoint receives no upload, policy or approval.
 feature=false
 samples=['telephone','llamigos','holdout','../../other','telephone']
 for(const [index,name] of ['telephone','llamigos','holdout'].entries()){
  await page.goto(origin+'/story')
  await page.locator('#samples').waitFor()
  assert(await gpu.isHidden())
  assert.equal(await page.locator('#samples button:visible').count(),3)
  await fits()
  await page.locator('#samples button').nth(index).press('Enter')
  await page.locator('#review').waitFor()
  assert(await page.locator('#samples').isHidden())
  assert(await page.locator('#remote-note').isHidden())
  assert(await page.locator('#sample-note').isVisible())
  assert(await page.locator('#trace-delivery').evaluate(el=>el.hidden))
  assert.equal(await page.locator('#clip-title').innerText(),['Elephants Dream','Llamigos','Sprite Fright'][index])
  assert(await page.locator('#make').isDisabled())
  assert.equal(await page.locator('#review input:checked').count(),0)
  assert.deepEqual(examples[index],{path:'/stories/example/'+name,type:'application/json',body:'{}',compute:undefined})
  await page.locator('#sample-note summary').press('Enter')
  assert.equal(await page.locator('#sample-note li:visible').count(),1)
  await fits()
 }
 assert.equal(examples.length,3)
 assert.equal(uploads.length,7)
 assert.deepEqual(errors,[])
 await page.close()
 console.log(width+'px GPU opt-in, CPU default, remote progress, ZIP recovery, deletion and saved examples passed')
}

;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{for(const width of [1280,320])await check(browser,width)}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
