// APP_URL=http://127.0.0.1:4317 node evaluation/progressive/browser.cjs
// Linux Chromium with keyboard and touch profiles. Deterministic service
// responses exercise slow processing and cancellation without running a model.
// PROGRESSIVE_LIVE=1 uses the real desktop bridge and checks rewind.
// PROGRESSIVE_FILM=/path/to/movie.mp4 opts into a local file. Live runs
// then wait for actual final-window analysis. Use only a permitted movie.
// PROGRESSIVE_SAMPLE=1 forces the repeated tracked fixture in any checkout.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { existsSync, mkdirSync, mkdtempSync, rmdirSync, statSync, unlinkSync } = require('node:fs')
const { basename, join, resolve } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const { chromium, devices } = require('../accessibility/node_modules/playwright')

const root = resolve(__dirname, '../..')
const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const fullFilm = join(root, '.local/story/elephants.mp4')
const shortFilm = join(root, 'data/sample/agent/short.mp4')
const minMovieBytes = 40 * 1024 * 1024
const live = process.env.PROGRESSIVE_LIVE === '1'
const customFilm = process.env.PROGRESSIVE_FILM

async function until(check, message, timeout=7000) {
  const end = Date.now() + timeout
  do {
    if (await check()) return
    await wait(45)
  } while (Date.now() < end)
  assert.fail(message)
}

function observe() {
  window.sources = []
  window.parts = []
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer?.duration > .25) {
      const film = document.querySelector('#film')
      const item = {time:film.currentTime, paused:film.paused, started:performance.now(),
        rate:this.playbackRate.value, offset:args[1],
        audible:this.buffer.getChannelData(0).some(value => Math.abs(value) > .015)}
      window.sources.push(item)
      this.addEventListener('ended', () => { item.elapsed = performance.now() - item.started })
    }
    return start.apply(this, args)
  }
  // Chromium omits file-backed Blob contents from Playwright's request body.
  const send = window.fetch
  window.fetch = function (url, init) {
    if (init?.body instanceof Blob) {
      const item = {file:init.body instanceof File, bytes:init.body.size, url}
      window.parts.push(item)
      if (item.bytes <= 128) init.body.arrayBuffer().then(b => { item.data = [...new Uint8Array(b)] })
    }
    return send.apply(this, arguments)
  }
}

function fixture() {
  if (customFilm) {
    const path = resolve(customFilm)
    assert.ok(existsSync(path) && statSync(path).isFile(), 'PROGRESSIVE_FILM must be an existing local file')
    return {path, cleanup() {}}
  }
  if (process.env.PROGRESSIVE_SAMPLE !== '1' && existsSync(fullFilm)) return {path: fullFilm, cleanup() {}}
  // Repeat the licensed Sintel excerpt by copying packets, without a transcode.
  const dir = mkdtempSync(join(__dirname, 'qa-film-'))
  const ignored = join(dir, '.local')
  const path = join(ignored, 'private-qa-movie.mp4')
  const cleanup = () => {
    if (existsSync(path)) unlinkSync(path)
    if (existsSync(ignored)) rmdirSync(ignored)
    rmdirSync(dir)
  }
  try {
    mkdirSync(ignored)
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-stream_loop', '7',
      '-i', join(root, 'data/sample/original.mp4'), '-c', 'copy', '-movflags', '+faststart', path])
    return {path, cleanup}
  } catch (error) { cleanup(); throw error }
}

async function tabTo(page, control) {
  for (let i = 0; i < 40; i++) {
    if (await control.evaluate(node => document.activeElement === node)) return
    await page.keyboard.press('Tab')
  }
  assert.fail('Keyboard could not reach ' + control)
}

async function bridgeSmoke(page, activate, bytes, duration) {
  const film = page.locator('#film')
  const control = page.locator('#describe-local')
  const target = Math.floor((duration - 2.1) / 8) * 8
  const response = (method, seek=false) => page.waitForResponse(r =>
    r.url().endsWith('/progressive/' + method) && (!seek || r.request().postDataJSON().seek === true))
  const status = async res => {
    assert.equal(res.status(), 200)
    const data = await res.json()
    assert.match(data.trace, /^[a-f0-9]{32}$/)
    assert.notEqual(data.state, 'error', data.error)
    return data
  }
  await film.evaluate((video, time) => { video.currentTime = time }, target)
  await page.waitForFunction(t => {
    const v = document.querySelector('#film')
    return !v.seeking && v.paused && v.readyState >= 2 && Math.abs(v.currentTime - t) < .1
  }, target)
  const started = Date.now()
  const elapsedSeconds = () => (Date.now() - started) / 1000
  let modelFailures
  try {
    const [opened, first, block] = await Promise.all([
      response('start'),response('status'),response('data'),activate(control)])
    assert.equal(opened.status(), 201)
    assert.equal(block.status(), 200)
    const {trace} = await opened.json()
    assert.match(trace, /^[a-f0-9]{32}$/)
    assert.equal(opened.request().postDataJSON().time, target)
    console.log('LIVE /progressive/start', {trace, target, elapsedSeconds:elapsedSeconds()})
    let data = await status(first)
    const deadline = Date.now() + 240000
    while (data.state === 'probing' || (customFilm && data.through <= target)) {
      assert.ok(Date.now() < deadline, 'Analysis did not reach the requested section')
      data = await status(await response('status'))
    }
    const {from,through,windows,skips,failures,state} = data
    console.log('LIVE /progressive/status', {trace:data.trace,state,from,through,windows,skips,failures,
      lines:data.lines.length, elapsedSeconds:elapsedSeconds()})
    assert.equal(from, target)
    if (customFilm) {
      assert.ok(windows > 0 && through > target && through <= duration + .1)
      modelFailures = failures
      for (const line of data.lines) {
        assert.ok(line.start >= target && line.end <= through && line.start < line.end)
        assert.equal(Buffer.from(line.audio,'base64').toString('ascii',0,4), 'RIFF')
      }
    }
    const [seek] = await Promise.all([response('status',true),activate(page.locator('#back'))])
    const request = seek.request().postDataJSON()
    assert.ok(Math.abs(request.time - (target - 10)) < .1)
    assert.deepEqual(request.known, [])
    const reset = await status(seek)
    assert.deepEqual(reset.lines, [])
    assert.equal(reset.from, Math.floor(request.time / 8) * 8)
    assert.equal(reset.through, reset.from)
    assert.ok(await film.evaluate((v,t) => v.paused && Math.abs(v.currentTime - t) < .1, request.time))
    assert.equal(await page.evaluate(() => sources.length), 0, 'A paused film spoke during a seek')
    console.log('LIVE /progressive/status after rewind', {trace:reset.trace,time:request.time,
      through:reset.through, elapsedSeconds:elapsedSeconds()})
  } finally {
    if (await control.getAttribute('data-active') !== null) {
      const [stop] = await Promise.all([response('stop'),activate(control)])
      assert.equal(stop.status(), 200)
    }
  }
  assert.match(await control.innerText(), /start descriptions/i)
  const sizes = () => page.evaluate(() => parts.map(part => part.bytes))
  const sent = await sizes()
  assert.ok(sent.length && sent.every(n => n > 0 && n <= 512 * 1024))
  const transferred = sent.reduce((total,n) => total+n,0)
  assert.ok(transferred < bytes, 'The entire file was transferred')
  await wait(1300)
  assert.deepEqual(await sizes(), sent, 'Real film kept transferring after Stop')
  console.log('LIVE /progressive/stop', {blocks:sent.length, transferred, bytes, elapsedSeconds:elapsedSeconds()})
  if (customFilm) assert.equal(modelFailures, 0, 'A model request failed in the live window')
}

async function runProfile(browser, profile, movie) {
  const mobile = profile === 'Pixel 7'
  const page = await browser.newPage({...devices[profile], reducedMotion: 'reduce', serviceWorkers: 'block'})
  page.setDefaultTimeout(15000)
  const errors = []
  const requests = []
  const service = live ? null : require('./qa-server.cjs').transport()
  let collecting = true
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    if (!req.url().startsWith('http')) return
    const path = new URL(req.url()).pathname
    const payload = path === '/progressive/data' ? '' : req.postData() || ''
    const info = req.url() + JSON.stringify(req.headers()) + payload
    if ([movie, shortFilm].some(p => info.includes(basename(p)))) errors.push('File name leaked to ' + path)
    if (collecting && req.method() !== 'GET') requests.push(req)
  })
  await page.addInitScript(observe)
  const film = page.locator('#film')
  const play = page.locator('#play')
  const paused = () => film.evaluate(video => video.paused)
  const progress = page.locator('#description-progress')
  const waitControl = page.locator('#wait-descriptions')
  const descriptions = page.locator('#describe-local')
  const status = page.locator('#description-status')
  const activate = async control => {
    if (mobile) return control.tap()
    await tabTo(page, control)
    await page.keyboard.press('Enter')
  }
  const choose = async path => {
    const previous = await film.evaluate(video => video.currentSrc)
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), activate(page.locator('#choose'))])
    await picker.setFiles(path)
    await page.waitForFunction(old => {
      const video = document.querySelector('#film')
      return video.currentSrc !== old && video.currentSrc.startsWith('blob:') && video.readyState >= 2 && Number.isFinite(video.duration)
    }, previous)
    assert.equal(await page.locator('#film-name').innerText(), basename(path))
  }
  const stale = async session => {
    await until(() => session.stopped, 'Session was never stopped')
    const before = [session.reads, session.polls.length, await page.evaluate(() => parts.length)]
    session.releaseRead.resolve()
    await wait(200)
    assert.deepEqual([session.reads, session.polls.length, await page.evaluate(() => parts.length)],
      before, 'Transferred a block after cancellation')
  }
  const startSession = async () => {
    const n = service.sessions.length
    await activate(descriptions)
    await until(() => service.sessions.length > n, 'Start did not request descriptions')
    return service.sessions[n]
  }
  const ask = async (text, id) => {
    const command = page.locator('#command')
    await command.fill(text)
    const [reply] = await Promise.all([page.waitForResponse(r => r.url().endsWith('/voice/turn')),
      command.press('Enter')])
    const sent = reply.request().postDataJSON()
    assert.equal(sent.movieSession, id)
    assert.equal(sent.player.descriptions, Boolean(id))
    assert.equal(sent.context, undefined)
    assert.equal(sent.permitFrame, false)
    assert.equal(sent.permitCaptions, false)
    const result = await reply.json()
    assert.match(result.trace, /^[a-f0-9]{32}$/)
    return result
  }
  const checkWaiting = async session => {
    const toggle = async () => {
      if (mobile) return waitControl.tap()
      await tabTo(page, waitControl)
      await page.keyboard.press('Space')
    }
    const edge = async () => {
      // Jump near the current coverage edge, then *play* across it.
      const target = session.through - 1.5
      await film.evaluate((v,t) => { v.currentTime = t }, target)
      await until(() => session.polls.some(p => p.seek && Math.abs(p.time - target) < .1),
        'Seek while waiting was never received')
      await until(() => progress.evaluate((el,t) => el.value >= t, session.through), 'Coverage did not recover')
      await activate(play)
      await until(async () => await paused() && /waiting for descriptions/i.test(await status.innerText()),
        'The movie passed the last checked scene without waiting')
      const position = await film.evaluate(video => video.currentTime)
      assert.ok(Math.abs(position - session.through) < .8, 'Wait paused at ' + position + ' instead of ' + session.through)
      assert.ok(await page.getByRole('button', {name:/stay paused/i}).isVisible())
    }
    await film.evaluate(video => video.pause())
    await toggle()
    assert.ok(await waitControl.isChecked())
    await edge()
    session.through += 14
    await until(() => progress.evaluate((el,t) => el.value >= t, session.through), 'No partial refill')
    assert.ok(await paused(), 'A partial refill started playback too early')
    session.through += 4
    await until(async () => !await paused(), 'A sufficient refill failed to resume playback')
    await film.evaluate(video => video.pause())
    await edge()
    await toggle()
    assert.ok(!await waitControl.isChecked())
    const resume = page.locator('#description-resume')
    assert.ok(await resume.and(page.getByRole('button', {name:/play now/i})).isVisible())
    session.through += 20
    await until(() => progress.evaluate((el,t) => el.value >= t, session.through), 'No refill after opting out')
    assert.ok(await paused(), 'Turning off wait mode caused unrequested playback')
    await activate(resume)
    await until(async () => !await paused(), 'Play now could not resume playback')
    console.log(profile, 'optional wait, partial and full refill, opt-out and Play now passed')
  }
  try {
    await page.route('**/*', route => {
      const {origin, pathname} = new URL(route.request().url())
      if (origin !== watch.origin) { errors.push('External request to ' + origin); return route.abort() }
      if (!live && pathname==='/transfer-policy')return route.fulfill({json:{uploads:true}})
      if (!live && pathname.startsWith('/progressive/')) return service.handle(route)
      return route.continue()
    })
    page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
    assert.equal((await page.goto(watch.href)).status(), 200)
    assert.equal(await page.evaluate(() => navigator.maxTouchPoints > 0), mobile)
    assert.ok(!await descriptions.isVisible(), 'Device descriptions must not start on the built-in demo')
    await choose(movie)
    const seconds = await film.evaluate(video => video.duration)
    const bytes = statSync(movie).size
    console.log(profile, 'local film', bytes, 'bytes', seconds, 'seconds')
    assert.ok(bytes > minMovieBytes && seconds > 60)
    assert.equal(await page.locator('#library').inputValue(), 'local')
    assert.ok(await film.evaluate(video => video.paused))
    assert.ok(await descriptions.isVisible(), 'No progressive description control on the selected full movie')
    assert.ok(await descriptions.and(page.getByRole('button', {name: /start descriptions/i})).isVisible())
    assert.equal(await status.getAttribute('role'), 'status')
    assert.match(await descriptions.getAttribute('aria-describedby'), /description-privacy/)
    assert.match(await page.locator('#description-privacy').innerText(), /workspace/i)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
    assert.ok(!await page.locator('#share').isChecked())
    assert.ok(!await page.locator('#share-captions').isChecked())
    assert.ok(requests.every(request => new URL(request.url()).pathname === '/voice/event'),
      'The movie opened a processing request without consent')
    if (live) {
      collecting = false
      await bridgeSmoke(page, activate, bytes, seconds)
      assert.deepEqual(errors, [])
      return
    }
    const {cue} = require('./qa-server.cjs')
    assert.ok(await waitControl.isVisible() && !await waitControl.isChecked(), 'Waiting must be optional')
    // Slow service with a paused movie must never start playback on its own.
    const first = await startSession()
    await until(() => first.reads >= 2 && first.polls.length, 'No status or media block exchange')
    assert.deepEqual(Object.keys(first.start).sort(), ['duration','size','time'])
    assert.equal(first.start.size, bytes)
    assert.ok(Math.abs(first.start.duration - seconds) < .01 && first.start.time === 0)
    assert.ok(await descriptions.and(page.getByRole('button', {name:/stop descriptions/i})).isVisible())
    assert.ok(!await page.locator('#share').isChecked() && !await page.locator('#share-captions').isChecked())
    const parts = await page.evaluate(() => window.parts)
    const header = await page.locator('#file').evaluate(async input =>
      [...new Uint8Array(await input.files[0].slice(0,128).arrayBuffer())])
    assert.deepEqual(parts, [{url:'/progressive/data', file:false, bytes:128, data:header}])
    const block = requests.find(r => r.url().endsWith('/progressive/data'))
    assert.equal(block.headers()['x-session'], first.id)
    assert.equal(block.headers()['x-request'], first.request)
    first.lines = [cue(.4), cue(1.4)]
    first.through = 35
    await until(() => first.polls.some(p => p.known?.includes(first.lines[0].id)), 'First cue never loaded')
    assert.ok(!first.polls.some(p => p.known?.includes(first.lines[1].id)), 'Overlapping cue was accepted')
    assert.ok(await progress.isVisible() && await paused())
    assert.equal(await page.evaluate(() => sources.length), 0)
    console.log(profile, 'consent, bounded transfer and paused buffer passed')

    // Audio starts on the actual film clock. The upcoming line overlaps it.
    await activate(play)
    await page.waitForFunction(() => sources.length)
    const line = await page.evaluate(() => sources[0])
    assert.ok(line.audible && !line.paused && line.time >= .25 && line.time < 1.25)
    await film.evaluate(video => video.dispatchEvent(new Event('waiting')))
    await page.waitForFunction(() => sources[0].elapsed > 0)
    assert.ok(await page.evaluate(() => sources[0].elapsed < 2300), 'Waiting let narration continue')
    await film.evaluate(video => video.dispatchEvent(new Event('playing')))
    await page.waitForFunction(() => sources.length === 2)
    await film.evaluate(video => { video.muted = true })
    await page.waitForFunction(() => sources[1].elapsed > 0)
    await film.evaluate(video => { video.playbackRate = 1.25 })
    await wait(200)
    assert.equal(await page.evaluate(() => sources.length), 2, 'Movie mute left descriptions playing')
    await film.evaluate(video => { video.muted = false })
    await page.waitForFunction(() => sources.length === 3)
    const resumed = await page.evaluate(() => sources[2])
    assert.equal(resumed.rate, 1.25)
    assert.ok(resumed.offset > 0 && Math.abs(resumed.offset + first.lines[0].start - resumed.time) < .1,
      'The interrupted cue did not resume at the movie position')
    await activate(play)
    await until(paused, 'Pause did not pause the movie')
    await film.evaluate(video => { video.playbackRate = 1 })
    const position = await film.evaluate(video => video.currentTime)
    first.lines = [cue(position + 10.4)]
    await activate(page.locator('#forward'))
    await until(() => first.polls.some(p => p.seek && Math.abs(p.time - position - 10) < .25),
      'Seek was not reported at the new position')
    assert.ok(await paused())
    const count = await page.evaluate(() => sources.length)
    await activate(play)
    await page.waitForFunction(n => sources.length > n, count)
    assert.ok(await page.evaluate(t => Math.abs(sources.at(-1).time - t) < .75, first.lines[0].start))
    await activate(play)
    await until(paused, 'Pause failed with active narration')
    await page.waitForFunction(() => sources.at(-1).elapsed > 0)
    assert.ok(await page.evaluate(() => sources.at(-1).elapsed < 3000), 'Audio ran through Pause')
    await activate(page.locator('#back'))
    await until(() => first.polls.some(p => p.seek && p.time < position + 5), 'Rewind did not reset buffer')
    await until(() => progress.evaluate(el => el.value > 0), 'Rewind left the session in a seeking state')

    // Hold one synthetic answer across Stop. A late response must not
    // restore the revoked film's topic or say anything about that film.
    await page.locator('#spoken').uncheck()
    const held = Promise.withResolvers()
    await page.route('**/voice/turn', async route => {
      await held.promise
      await route.fulfill({json:{action:'question', context:'b2a6c5cd-b505-4d76-ae72-7620eee2accb',
        reply:'QA stale reply'}})
    }, {times:1})
    try {
      const input = page.locator('#command')
      await input.fill('What happened?')
      const [pending] = await Promise.all([page.waitForRequest(r => r.url().endsWith('/voice/turn')),
        input.press('Enter')])
      assert.equal(pending.postDataJSON().movieSession, first.id)
      await activate(descriptions)
    } finally { held.resolve() }
    await stale(first)
    assert.ok(!await progress.isVisible())
    assert.ok(!await page.locator('#thread').isVisible())
    assert.doesNotMatch(await page.locator('#reply').innerText(), /QA stale/)
    const answer = await ask('How much time is left?')
    assert.equal(answer.source, 'app')
    assert.ok(await paused())
    console.log(profile, 'Intercepted timing and revocation passed. Live /voice/turn trace', answer.trace)

    // Start while playing. A pending read must not survive a film replacement.
    await activate(play)
    await until(async () => !await paused(), 'Native playback unavailable')
    const second = await startSession()
    await until(() => second.polls.length && second.reads >= 2, 'Restart failed')
    assert.ok(await paused(), 'Did not wait for coverage')
    second.through = 45
    await until(async () => !await paused(), 'Playing movie did not resume after buffering')
    await checkWaiting(second)
    await choose(shortFilm)
    await stale(second)
    assert.ok(await paused())
    assert.match(await descriptions.innerText(), /start descriptions/i)
    assert.ok(!await progress.isVisible())
    service.fail = true
    await activate(descriptions)
    await until(async () => /busy|unavailable|retry/i.test(await status.innerText()), 'Startup error was silent')
    assert.match(await descriptions.innerText(), /start descriptions/i)
    assert.ok(await paused() && await descriptions.isEnabled())
    service.fail = false

    // Real typed voice command, no speech synthesis. Pause during warm-up
    // wins over auto-resume even if the next poll reports the entire film.
    await activate(play)
    await until(async () => !await paused(), 'Could not play replacement')
    const warm = await startSession()
    await until(() => warm.polls.length && warm.reads >= 2, 'Could not retry after a failed Start')
    assert.ok(await paused())
    const result = await ask('Pause', warm.id)
    assert.equal(result.action, 'pause')
    warm.through = warm.start.duration
    await until(() => progress.evaluate(el => el.value > 0), 'Replacement buffer did not fill')
    await wait(250)
    assert.ok(await paused(), 'Warm-up overrode the Pause command')
    warm.through = 0
    await film.evaluate(video => { video.currentTime = video.duration - .6 })
    await until(() => warm.polls.some(p => p.seek), 'Near-end seek was not received')
    await activate(play)
    await page.waitForFunction(() => document.querySelector('#film').ended)
    await stale(warm)
    assert.match(await descriptions.innerText(), /start descriptions/i)
    assert.ok(!await progress.isVisible())
    console.log(profile, 'Intercepted 503, retry and natural end passed. Live /voice/turn Pause trace', result.trace)
    await film.evaluate(video => { video.currentTime = 0 })
    await page.waitForFunction(() => !document.querySelector('#film').seeking)
    const release = service.delayStart()
    const delayed = await startSession()
    await activate(page.locator('#forget'))
    release()
    await stale(delayed)
    assert.equal(delayed.reads + delayed.polls.length, 0, 'Forgotten film still sent data')
    assert.equal(await page.locator('#library').inputValue(), 'bowl')
    assert.ok(!await descriptions.isVisible())
    assert.equal(await page.evaluate(() => parts.length), 3)
    console.log(profile, 'automatic resume, replacement and late Start response passed')
    assert.deepEqual(errors, [])
  } finally { await page.close(); service?.dispose() }
}

async function run() {
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(watch.hostname), 'Use a local server')
  const movie = fixture()
  console.log(live ? 'LIVE progressive API, no synthetic responses'
    : 'INTERCEPTED progressive API with synthetic timing and audio. Only real voice turns report traces.')
  const errors = []
  try {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
    try {
      for (const profile of live ? ['Desktop Edge'] : ['Desktop Edge', 'Pixel 7']) {
        try { await runProfile(browser, profile, movie.path) }
        catch (error) { errors.push(profile + ' ' + error.stack) }
      }
    } finally { await browser.close() }
  } finally { movie.cleanup() }
  if (errors.length) throw new Error(errors.join('\n'))
}

run().catch(error => { console.error(error); process.exitCode = 1 })
