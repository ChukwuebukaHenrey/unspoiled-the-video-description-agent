// Opt in with APP_URL=http://127.0.0.1:3000 node evaluation/progressive/dialogue-live.cjs
// No routes are intercepted. LIVE_ACTION=1 follows dialogue into a shot of
// several men approaching a window, with Wait for descriptions enabled.
const assert = require('node:assert/strict')
const {statSync} = require('node:fs')
const {resolve} = require('node:path')
const {setTimeout:wait} = require('node:timers/promises')
const {chromium} = require('../accessibility/node_modules/playwright')

const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const film = resolve(__dirname, '../../.local/progressive/feature/film.mp4')
const action = process.env.LIVE_ACTION==='1'
const start = action ? 2616 : 1152
const seconds = action ? 32.25 : 42
const elapsed = t => +((performance.now()-t)/1000).toFixed(3)

async function run() {
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(watch.hostname), 'Use a loopback server')
  const size = statSync(film).size
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  const page = await browser.newPage({serviceWorkers:'block'})
  const video = page.locator('#film')
  const toggle = page.locator('#describe-local')
  const play = page.locator('#play')
  const errors = [], samples = [], accepted = [], ranges = new Map(), traces = new Set()
  const proposed = new Map()
  let began, stopping = false
  const response = endpoint => page.waitForResponse(r => r.url().endsWith('/progressive/'+endpoint))
  page.on('pageerror', error => errors.push(error))
  page.on('response', async res => {
    const path = new URL(res.url()).pathname
    if (!path.startsWith('/progressive/')) return
    try {
      if (!res.ok()) {
        if (stopping && path==='/progressive/read' && res.status()===410) return
        throw Error(path+' HTTP '+res.status())
      }
      if (path==='/progressive/read') {
        const part = await res.json()
        if (part) ranges.set(part.request,part.end-part.start)
      }
      if (path==='/progressive/data') accepted.push(res.request().headers()['x-request'])
      if (path!=='/progressive/status') return
      const {time,playing,playback} = res.request().postDataJSON()
      const {state,error,trace,through,windows,noGap,skips,failures,late,count,lines} = await res.json()
      if (state==='error') throw Error(error)
      const sample = {elapsed:elapsed(began),state,time,playing,through,lead:+(through-time).toFixed(3),
        windows,noGap,skips,failures,late,count,lines:lines.length,trace}
      samples.push(sample)
      if (action) for (const line of lines) {
        if (proposed.has(line.id)) continue
        const {start,end,text} = line
        proposed.set(line.id,{start,end,text})
        console.log('LIVE proposed',JSON.stringify({start,end,text}))
      }
      if (!traces.has(trace) || (action && samples.at(-2)?.playing!==playing)) {
        traces.add(trace)
        console.log('LIVE status', JSON.stringify({...sample,playback}))
      }
    } catch (error) { errors.push(error) }
  })
  async function untilStatus(predicate, timeout) {
    const deadline = performance.now()+timeout
    while (performance.now()<deadline) {
      if (errors.length) throw errors[0]
      const match = samples.find(predicate)
      if (match) return match
      await wait(50)
    }
    assert.fail('No matching status. Latest '+JSON.stringify(samples.at(-1)))
  }
  const ask = async stage => {
    const pending=page.waitForResponse(r => r.url().endsWith('/voice/turn'))
    const input=page.locator('#command')
    await input.fill('What just happened?')
    await input.press('Enter')
    const r=await pending
    assert.equal(r.status(),200)
    const {reply,source,trace,outcome}=await r.json()
    await page.waitForFunction(()=>document.querySelector('#talk').dataset.phase==='idle')
    console.log('LIVE answer', JSON.stringify({stage,source,trace,outcome,reply}))
    const time=await video.evaluate(v=>v.currentTime)
    for (const line of proposed.values()) {
      if(line.end>time)assert.ok(!reply.includes(line.text),'Answer disclosed a future line')
    }
    const last=[...proposed.values()].filter(line=>line.end<=time).at(-1)
    if(stage!=='after'||!last)assert.equal(source,'none')
    else if(time-last.end<=16){
      assert.equal(source,'narration')
      assert.ok(reply.includes(last.text))
      if(time-last.end>8)assert.ok(reply.includes(Math.round(time-last.end)+' seconds ago'))
    }
  }
  try {
    page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
    assert.equal((await page.goto(watch.href)).status(),200)
    const [picker] = await Promise.all([page.waitForEvent('filechooser'),page.locator('#choose').click()])
    await picker.setFiles(film)
    await page.waitForFunction(() => {
      const v = document.querySelector('#film')
      return v.currentSrc.startsWith('blob:') && v.readyState>=2 && v.duration>5000
    })
    await video.evaluate((v,t) => { v.currentTime=t },start)
    await page.waitForFunction(t => {
      const v = document.querySelector('#film')
      return !v.seeking && v.paused && Math.abs(v.currentTime-t)<.01 && v.readyState>=2
    },start)
    assert.ok(!await page.locator('#wait-descriptions').isChecked())
    if (action) {
      await page.locator('#wait-descriptions').check()
      await page.locator('#spoken').uncheck()
    }
    assert.equal(accepted.length,0)
    began=performance.now()
    const [opened] = await Promise.all([response('start'),toggle.click()])
    assert.equal(opened.status(),201)
    assert.equal(opened.request().postDataJSON().time,start)
    const {trace} = await opened.json()
    console.log('LIVE open', JSON.stringify({elapsed:elapsed(began),trace,start,size}))
    const ready = await untilStatus(s => s.state==='ready' && s.windows>=2 && s.lead>=16,180000)
    assert.ok(await video.evaluate(v => v.paused && v.playbackRate===1))
    console.log('LIVE ready', JSON.stringify(ready))
    if(action)await ask('before')
    const playAt = performance.now()
    await play.click()
    await page.waitForFunction(t => document.querySelector('#film').currentTime>=t,start+seconds,{timeout:action?790000:75000})
    await wait(Math.max(0,seconds*1000-(performance.now()-playAt)))
    assert.ok(await video.evaluate(v => !v.paused && v.playbackRate===1))
    await play.click()
    const wallSeconds = elapsed(playAt)
    const mediaSeconds = +(await video.evaluate(v => v.currentTime)-start).toFixed(3)
    const last = await untilStatus(s => !s.playing && s.time>=start+seconds,15000)
    const playing = samples.filter(s => s.playing)
    const minLead = Math.min(...playing.map(s => s.lead))
    console.log('LIVE playback', JSON.stringify({wallSeconds,mediaSeconds,minLead,polls:playing.length,last}))
    if(action){
      await ask('after')
      const reset=page.waitForResponse(r=>r.url().endsWith('/progressive/status')&&r.request().postDataJSON().seek)
      await video.evaluate((v,t)=>{v.currentTime=t},start)
      assert.equal((await reset).status(),200)
      await ask('rewind')
    }
    stopping=true
    const [stopped] = await Promise.all([response('stop'),toggle.click()])
    assert.equal(stopped.status(),200)
    const {playback} = stopped.request().postDataJSON()
    const transfers = accepted.length
    await wait(1300)
    const blocks = accepted.map(key => ranges.get(key))
    const bytes = blocks.reduce((sum,n) => sum+n,0)
    console.log('LIVE stopped', JSON.stringify({elapsed:elapsed(began),playback,transfers,bytes,size}))
    assert.deepEqual(errors,[])
    assert.equal(accepted.length,transfers)
    assert.ok(blocks.every(n => n>0 && n<=512*1024) && bytes>0 && bytes<size)
    assert.ok(mediaSeconds>=seconds && wallSeconds>=seconds && playing.length>0)
    if(action){
      assert.ok(samples.every(s=>s.skips===0 && s.failures===0 && s.late===0))
      assert.ok(last.through>=last.time && last.windows-last.noGap>=2)
      assert.ok(minLead>=-.15,'Wait failed to hold the movie at a section boundary')
      assert.equal(playback.interrupted,0)
      assert.equal(playback.finished,[...proposed.values()].filter(line=>line.end<=last.time).length)
      return
    }
    assert.ok(minLead>0)
    assert.equal(last.noGap,last.windows)
    assert.ok(last.through>=last.time)
    assert.ok(samples.every(s => s.skips===0 && s.failures===0 && s.late===0 && s.count===0 && s.lines===0))
    assert.deepEqual(playback,{finished:0,interrupted:0,waits:0})
  } finally {
    stopping=true
    try {
      if (await toggle.getAttribute('data-active',{timeout:2000}) !== null)
        await Promise.all([response('stop'),toggle.click()])
    } finally { await browser.close() }
  }
}

run().catch(error => { console.error(error); process.exitCode=1 })
