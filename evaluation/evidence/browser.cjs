// Check the actual demo route and portable HTML against the recorded runs.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const {rows}=require('../../public/comparison.json')
const url=process.env.APP_URL||'http://127.0.0.1:4317/'
const expected=(film,filter)=>rows.filter(r=>{
 if(film==='Charade'&&!r.id.startsWith('C'))return false
 if(film==='Tears of Steel'&&!r.id.startsWith('H'))return false
 const a=r['4B'].after.action,b=r['9B'].after.action
 if(filter==='fixed')return ['4B','9B'].some(m=>r[m].after.action===r.expected&&r[m].before.action!==r.expected)
 if(filter==='miss')return a!==r.expected||b!==r.expected
 if(filter==='unsafe')return r.expected!=='KEEP'&&[a,b].includes('KEEP')
 if(filter==='disagree')return a!==b
 return true
})
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  for(const offline of process.argv[2]?[false,true]:[false]){
   const page=await browser.newPage({viewport:{width:1280,height:850}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   page.on('response',resp=>{if(resp.status()>=400)errors.push(resp.url())})
   page.setDefaultTimeout(15000)
   if(offline){
    page.on('request',r=>{if(r.url().startsWith('http'))errors.push(r.url())})
    await page.setContent(fs.readFileSync(process.argv[2],'utf8'))
   }else await page.goto(new URL('/comparison',url).href)
   await page.waitForSelector('#results:visible')
   assert.equal(await page.isVisible('#live'),!offline)
   assert.equal(await page.locator('#scores tr').count(),4)
   for(const [a,b] of [['C1','C5'],['C2','C6']]){
    await page.selectOption('#draft',a)
    for(const id of [a,b]){
     assert.equal(await page.inputValue('#draft'),id)
     await page.locator('video').evaluate(v=>v.play())
     await page.waitForFunction(()=>document.querySelector('video').currentTime>0)
     await page.click('#swap')
    }
   }
   const seen=new Set()
   for(const r of rows){
    await page.selectOption('#draft',r.id)
    assert.equal(await page.innerText('#line'),'“'+r.line+'”')
    await page.waitForFunction(()=>[...document.querySelectorAll('#frames img')].every(i=>i.complete&&i.naturalWidth===320&&i.alt.length>18))
    assert.equal(await page.locator('#frames img').count(),3)
    for(const link of await page.locator('.links a').all()){
     const id=(await link.getAttribute('href')).split('/').at(-2)
     assert.match(id,/^[a-f0-9]{32}$/)
     seen.add(id)
    }
   }
   assert.equal(seen.size,64)
   await page.click('#prev')
   assert.equal(await page.inputValue('#draft'),'H7')
   await page.click('#next')
   assert.equal(await page.inputValue('#draft'),'H8')
   assert(await page.isDisabled('#next'))
   await page.setViewportSize({width:360,height:780})
   for(const film of ['Combined','Charade','Tears of Steel']){
    await page.selectOption('#film',film)
    for(const filter of ['fixed','miss','unsafe','disagree','all']){
     await page.selectOption('#filter',filter)
     const wanted=expected(film,filter)
     assert.equal(await page.locator('#draft option').count(),wanted.length)
     assert.equal(await page.isVisible('#case'),wanted.length>0)
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
   }
   assert.deepEqual(errors,[])
   console.log(offline?'Offline':'Served','comparison passed 16 drafts, 64 links, 15 filter combinations and 360 px layout')
   await page.close()
  }
 }finally{await browser.close()}
})()
