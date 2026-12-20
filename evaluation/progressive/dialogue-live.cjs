// Opt in with APP_URL=http://127.0.0.1:3000 node evaluation/progressive/dialogue-live.cjs
// One real-time sample of dialogue-heavy playback. No routes are intercepted.
const assert = require('node:assert/strict')
const {statSync} = require('node:fs')
const {resolve} = require('node:path')
const {setTimeout:wait} = require('node:timers/promises')
const {chromium} = require('../accessibility/node_modules/playwright')

const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const film = resolve(__dirname, '../../.local/progressive/feature/film.mp4')
const start = 1152
const seconds = 42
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
      const {time,playing} = res.request().postDataJSON()
      const {state,error,trace,through,windows,noGap,skips,failures,late,count,lines} = await res.json()
      if (state==='error') throw Error(error)
      const sample = {elapsed:elapsed(began),state,time,playing,through,lead:+(through-time).toFixed(3),
        windows,noGap,skips,failures,late,count,lines:lines.length,trace}
      samples.push(sample)
      if (!traces.has(trace)) {
        traces.add(trace)
        console.log('LIVE status', JSON.stringify(sample))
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
  try {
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
    const playAt = performance.now()
    await play.click()
    await page.waitForFunction(t => document.querySelector('#film').currentTime>=t,start+seconds,{timeout:75000})
    await wait(Math.max(0,seconds*1000-(performance.now()-playAt)))
    assert.ok(await video.evaluate(v => !v.paused && v.playbackRate===1))
    await play.click()
    const wallSeconds = elapsed(playAt)
    const mediaSeconds = +(await video.evaluate(v => v.currentTime)-start).toFixed(3)
    const last = await untilStatus(s => !s.playing && s.time>=start+seconds,15000)
    const playing = samples.filter(s => s.playing)
    const minLead = Math.min(...playing.map(s => s.lead))
    console.log('LIVE playback', JSON.stringify({wallSeconds,mediaSeconds,minLead,polls:playing.length,last}))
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
    assert.ok(mediaSeconds>=seconds && wallSeconds>=seconds && playing.length>0 && minLead>0)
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
