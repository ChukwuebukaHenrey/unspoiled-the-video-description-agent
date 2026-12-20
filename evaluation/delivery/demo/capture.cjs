// Local-only screen recorder. Run from the repository root. See README.md.
// The app supplies every picture of its interface. The private working folder
// also stores the project capability, never included in the movie or captions.
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {setTimeout:wait}=require('node:timers/promises')
const root=path.resolve('.local/walkthrough')
const source=path.join(root,'Elephants-Dream.mp4')
const app='http://127.0.0.1:4339'
const mode=process.argv[2]||'preview'
const out=path.join(root,mode)
const project=path.join(root,'project.private')
const save=(file,data)=>fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{mode:0o600})
assert(['preview','capture','review','player'].includes(mode))
fs.mkdirSync(out,{mode:0o700,recursive:true})

if(!fs.existsSync(source)&&['preview','capture'].includes(mode)){
 const normalized=process.env.NORMALIZED_FILM||'.local/'+JSON.parse(fs.readFileSync('.local/continuity/movement/b/input.json')).id+'/film.mp4'
 execFileSync('ffmpeg',['-v','error','-threads','1','-ss','8.000','-i',normalized,'-t','5.291667',
  '-c:v','libx264','-threads','2','-crf','14','-c:a','aac','-b:a','160k','-movflags','+faststart','-map_metadata','-1',source])
}
async function record(page){
 const cd=await page.context().newCDPSession(page)
 const resume=mode==='capture'&&process.argv.includes('--resume')
 const saved=name=>JSON.parse(fs.readFileSync(path.join(out,name+'.json')))
 const frames=resume?saved('frames'):[],marks=resume?saved('marks'):[]
 const started=resume?fs.statSync(path.join(out,'upload.png')).mtimeMs-marks.find(m=>m.name==='upload').ms:Date.now()
 const stamp=()=>Date.now()-started
 const mark=name=>{
  marks.push({name,ms:stamp()})
  save(path.join(out,'marks.json'),marks)
  console.log((stamp()/1000).toFixed(2),name)
 }
 const shot=async(name)=>{
  await page.screenshot({path:path.join(out,name+'.png')})
  mark(name)
 }
 cd.on('Page.screencastFrame',async ({data,sessionId})=>{
  const ms=stamp()
  await cd.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  if(frames.length&&ms-frames.at(-1).ms<28)return
  const file=String(frames.length).padStart(5,'0')+'.jpg'
  frames.push({ms,file})
  fs.writeFileSync(path.join(out,file),Buffer.from(data,'base64'))
 })
 await cd.send('Page.startScreencast',{format:'jpeg',quality:97,everyNthFrame:1})
 try{
  if(mode==='player'){
   await page.goto(app+'/agent-listen')
   await page.locator('section').filter({hasText:/Elephants Dream/i}).first().evaluate(el=>el.scrollIntoView({block:'center'}))
   await wait(1250)
   await shot('telephone')
   return
  }
  if(mode==='review'){
   const id=fs.readFileSync(project,'utf8')
   assert(/^[0-9a-f]{32}$/.test(id))
   await page.goto(app+'/story#'+id)
   await page.locator('#events .cue').first().waitFor()
   const selections=process.argv.slice(3)
   assert(selections.length,'Check the film first. Supply the zero-based row number of each verified line.')
   await wait(1250)
   const cues=JSON.parse(fs.readFileSync(path.join(root,'capture','rows.json')))
   for(const key of selections){
    const i=Number(key),cue=page.locator('#events .cue').nth(i)
    assert(cues[i]?.line)
    assert.equal(await cue.locator('.line').inputValue(),cues[i].line)
    assert.equal(await cue.locator('.seen').inputValue(),cues[i].seen)
    await cue.evaluate(el=>el.closest('section').scrollIntoView({block:'start',behavior:'instant'}))
    await wait(770)
    await shot('line-'+i)
    await cue.getByRole('checkbox').focus()
    await wait(540)
    await page.keyboard.press('Space')
    await wait(980)
    await shot('checked-'+i)
   }
   const button=page.locator('#make')
   await button.focus()
   await button.evaluate(el=>el.scrollIntoView({block:'center',behavior:'smooth'}))
   await wait(1200)
   await shot('before-mix')
   const submitted=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/render'))
   await page.keyboard.press('Enter')
   const request=await submitted
   const {rows}=request.postDataJSON()
   assert.equal(rows.length,selections.length)
   for(const r of rows)assert(selections.some(i=>r.line===cues[i].line&&r.seen===+cues[i].seen&&r.priority===cues[i].priority))
   await wait(300)
   await shot('mixing')
   await page.locator('#result').waitFor({timeout:125000})
   await page.locator('#result').evaluate(el=>el.scrollIntoView({block:'center',behavior:'smooth'}))
   await wait(1250)
   await shot('ready')
   console.log(await page.locator('#summary').innerText())
   if(!await page.locator('#output').isVisible())return
   for(const kind of ['mp4','vtt','m4a']){
    const download=page.waitForEvent('download')
    await page.locator('[data-type='+kind+']').click()
    await (await download).saveAs(path.join(out,'result.'+kind))
   }
   await wait(900)
   await shot('downloaded')
   return
  }
  if(resume){
   const id=fs.readFileSync(project,'utf8')
   assert(/^[0-9a-f]{32}$/.test(id))
   await page.goto(app+'/story#'+id)
   mark('resume')
  }else{
   if(mode==='capture')assert(!fs.existsSync(project),'A recording already exists in this private working folder.')
   await page.goto(app+'/story')
   await wait(1200)
   await shot('form')
   await page.locator('#file').focus()
   await wait(850)
   const chooser=page.waitForEvent('filechooser')
   await page.keyboard.press('Space')
   await (await chooser).setFiles(source)
   await wait(960)
   await shot('chosen')
   await page.locator('#upload-clip button').focus()
   await wait(780)
   await shot('submit')
   if(mode==='preview')return
   const uploaded=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===app+'/stories',{timeout:60000})
   await page.keyboard.press('Enter')
   mark('posted')
   await wait(120)
   await shot('upload')
   const response=await uploaded
   assert.equal(response.status(),202)
   await page.waitForURL(/#[a-f0-9]{32}$/)
   const id=new URL(page.url()).hash.slice(1)
   assert(/^[0-9a-f]{32}$/.test(id))
   fs.writeFileSync(project,id,{mode:0o600,flag:'wx'})
  }
  await page.waitForSelector('#project:visible')
  const stages=resume&&fs.existsSync(path.join(out,'stages.json'))?saved('stages'):[]
  let last=stages.at(-1)?.status||'',i=stages.length
  while(stamp()<1800000){
   const status=await page.locator('#status').innerText()
   if(status!==last){
    assert(!/failed|did not finish|interrupted|could not check/i.test(status))
    last=status
    console.log(status)
    await wait(220)
    const name='stage-'+i++
    await shot(name)
    stages.push({name,status})
    save(path.join(out,'stages.json'),stages)
   }
   if(await page.isVisible('#review'))break
   await wait(440)
  }
  await page.locator('#review').waitFor()
  await shot('ready')
  const rows=await page.locator('#events .cue').evaluateAll(cues=>cues.map(c=>({
   line:c.querySelector('.line').value,seen:c.querySelector('.seen').value,
   priority:c.querySelector('.priority').value,reason:c.closest('section').querySelector('.action').textContent
  })))
  save(path.join(out,'rows.json'),rows)
  console.log(rows)
  await wait(850)
  await page.locator('#film').focus()
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>.05)
  mark('play')
  await page.waitForFunction(()=>document.querySelector('#film').ended)
  await shot('played')
  for(let i=0;i<rows.length;i++){
   await page.locator('#events .cue').nth(i).evaluate(el=>el.closest('section').scrollIntoView({block:'start',behavior:'smooth'}))
   await wait(1530)
   await shot('suggestion-'+i)
   await wait(1500)
  }
 }finally{
  await cd.send('Page.stopScreencast')
  await wait(140)
  save(path.join(out,'frames.json'),frames)
 }
}
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:820,height:720},deviceScaleFactor:1.5})
  await page.route('**/*',route=>{
   const req=route.request()
   const allow=req.url().startsWith(app+'/')&&(req.method()==='GET'||
    mode==='capture'&&req.url()===app+'/stories'&&req.method()==='POST'||
    mode==='review'&&req.url().endsWith('/render')&&req.method()==='POST')
   return allow?route.continue():route.abort()
  })
  await record(page)
 }finally{await browser.close()}
}
run().catch(e=>{console.error(String(e).replace(/[0-9a-f]{32}/g,'[private]'));process.exitCode=1})
