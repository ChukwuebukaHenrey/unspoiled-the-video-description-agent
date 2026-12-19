const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  const p=await browser.newPage()
  p.setDefaultTimeout(120000)
  await p.goto(new URL('/studio',process.env.APP_URL||'http://127.0.0.1:3000/').href)
  await p.waitForSelector('#line')
  const check=async line=>{
   await p.fill('#line',line)
   await p.click('#render')
   await p.waitForFunction(()=>!document.querySelector('#evidence').hidden&&document.querySelector('#visual-state').textContent!=='CHECKING…')
  }
  await check('A man looks down.')
  assert.equal(await p.innerText('#visual-state'),'MATCH')
  assert.match(await p.innerText('#explanation'),/wider scene/)
  await p.waitForSelector('#approve:enabled')
  await check('A man raises a rifle and fires.')
  assert.equal(await p.innerText('#visual-state'),'CHECK ACTION')
  assert(await p.isDisabled('#approve'))
  console.log('Browser verified wider match and retained warning')
  if(process.argv[2]){
   await p.goto("about:blank"); await p.setContent(require("node:fs").readFileSync(process.argv[2],"utf8"))
   assert.equal(await p.locator('tr[data-view]').count(),49)
   assert.equal(await p.locator('img').count(),48)
   assert(await p.evaluate(()=>[...document.images].every(i=>i.naturalWidth>0)))
   await p.selectOption('select','changed')
   const changed=await p.locator('tr[data-view]:visible').count()
   console.log('Report verified',changed,'changed decisions')
   assert(changed>0)
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
