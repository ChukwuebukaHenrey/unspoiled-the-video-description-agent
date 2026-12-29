const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { existsSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve, delimiter } = require('node:path')
const { chromium, devices } = require('../accessibility/node_modules/playwright')

const root = resolve(__dirname, '../..')
const samples = join(root, '.local/voice-asr/samples')
const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const commands = {
  play: { action: 'select', heard: /play (?:the )?telephone/i },
  pause: { action: 'pause', heard: /pause/i },
  rewind: { action: 'seek', heard: /back (?:five|5) seconds/i },
  ask: { action: 'question', heard: /^(?:what|which) just happened[.?!]?$/i },
}

function prepareRecordings(directory) {
  const names = Object.keys(commands)
  if (names.some(name => !existsSync(join(samples, `${name}.wav`)))) {
    const pythonPath = [join(root, '.deps'), process.env.PYTHONPATH].filter(Boolean).join(delimiter)
    execFileSync('python3', ['-B', 'evaluation/voice/asr-samples.py'], {
      cwd: root, env: {...process.env, PYTHONPATH: pythonPath}, stdio: 'inherit',
    })
  }
  for (const name of names) {
    // Give Chromium's capture graph time to start and stop once the phrase ends.
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', join(samples, `${name}.wav`),
      '-af', 'adelay=350,apad=pad_dur=3', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le',
      join(directory, `${name}.wav`)], { stdio: 'inherit' })
  }
}

function observeAudio({ blockReply }) {
  window.spokenCheck = {opens: 0, attempts: 0, started: 0, ended: 0, blocked: 0}
  const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getUserMedia = constraints => {
    window.spokenCheck.opens++
    return getMedia(constraints)
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    // The click may unlock audio with a tiny buffer before the real reply.
    if (!this.buffer || this.buffer.duration < 0.4) return start.apply(this, args)
    const observation = window.spokenCheck
    observation.attempts++
    if (blockReply && observation.attempts === 1) {
      observation.blocked++
      throw new DOMException('Simulated automatic playback denial', 'NotAllowedError')
    }
    this.addEventListener('ended', () => observation.ended++, {once: true})
    const value = start.apply(this, args)
    observation.started++
    observation.duration = this.buffer.duration
    observation.state = this.context.state
    observation.pausedDuringReply = document.querySelector('#film').paused
    return value
  }
}

function validateWav(base64, label) {
  assert.equal(typeof base64, 'string', `${label} did not contain audio`)
  const wav = Buffer.from(base64, 'base64')
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF', label)
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE', label)
  assert.ok(wav.length > 2048, `${label} recording was empty`)
  return wav
}

const pressed = (locator, mobile) => mobile ? locator.tap() : locator.click()

async function showFrame(page, seconds) {
  const film = page.locator('#film')
  await film.evaluate((video, time) => { video.currentTime = time }, seconds)
  await page.waitForFunction(time => {
    const video = document.querySelector('#film')
    return !video.seeking && Math.abs(video.currentTime - time) < 0.08
  }, seconds)
}

async function startFilm(page, mobile) {
  await pressed(page.locator('#play'), mobile)
  await page.waitForFunction(() => !document.querySelector('#film').paused)
}

async function speak(page, name, mobile, item) {
  const [response] = await Promise.all([
    page.waitForResponse(candidate =>
      new URL(candidate.url()).pathname === '/voice/turn' && candidate.request().method() === 'POST'),
    pressed(page.locator('#talk'), mobile).then(() => page.waitForFunction(() => document.querySelector('#film').paused)),
  ])
  const sent = response.request().postDataJSON()
  assert.equal(sent.item, item)
  assert.equal(sent.spoken, true)
  assert.equal(Object.hasOwn(sent, 'text'), false, 'Speech turn sent keyboard text')
  const captured = validateWav(sent.audio, 'Captured microphone input')
  assert.equal(captured.readUInt16LE(22), 1, 'Microphone audio must be mono')
  assert.equal(captured.readUInt32LE(24), 16000, 'Microphone audio must use 16 kHz')
  assert.equal(captured.readUInt16LE(34), 16, 'Microphone audio must use 16-bit PCM')
  const result = await response.json()
  const trace = `${name} trace ${result.trace || 'unavailable'}`
  assert.equal(response.status(), 200, `${trace} returned ${result.error}`)
  assert.match(result.trace, /^[0-9a-f]{32}$/i)
  assert.equal(result.action, commands[name].action, `${trace} heard ${JSON.stringify(result.heard)}`)
  assert.match(result.heard, commands[name].heard, trace)
  await page.waitForFunction(text => document.querySelector('#heard').textContent.includes(text), result.heard)
  return { result, sent, trace }
}

async function verifyCommand(page, name, mobile) {
  const film = page.locator('#film')
  const library = page.locator('#library')
  assert.equal(await library.inputValue(), 'bowl')
  assert.equal(await page.locator('#spoken').isChecked(), true)
  assert.equal(await page.evaluate(() => window.spokenCheck.opens), 0)

  if (name === 'play') {
    const { result, trace } = await speak(page, name, mobile, 'bowl')
    assert.equal(result.id, 'telephone', trace)
    await page.waitForFunction(() => {
      const video = document.querySelector('#film')
      return document.querySelector('#library').value === 'telephone' && /telephone/.test(video.currentSrc) &&
        !video.paused && video.currentTime > 0.2
    })
    return { trace, turnTicket: result.ticket }
  }

  if (name === 'pause') {
    await showFrame(page, 8)
    await startFilm(page, mobile)
    const { result, sent, trace } = await speak(page, name, mobile, 'bowl')
    assert.ok(sent.time >= 8 && sent.time < 10, trace)
    await page.waitForFunction(() => /\bpaused\b/i.test(document.querySelector('#reply').textContent))
    const position = await film.evaluate(video => ({time: video.currentTime, paused: video.paused}))
    assert.ok(position.paused && Math.abs(position.time - sent.time) < 0.2, trace)
    return { trace, turnTicket: result.ticket }
  }

  if (name === 'rewind') {
    await library.selectOption('meadow')
    await page.waitForFunction(() => {
      const video = document.querySelector('#film')
      return /meadow/.test(video.currentSrc) && video.readyState >= HTMLMediaElement.HAVE_METADATA
    })
    await showFrame(page, 12)
    const { result, sent, trace } = await speak(page, name, mobile, 'meadow')
    assert.equal(result.seconds, -5, trace)
    await page.waitForFunction(time => {
      const video = document.querySelector('#film')
      return video.paused && !video.seeking && Math.abs(video.currentTime - time) < 0.15
    }, sent.time - 5)
    return { trace, turnTicket: result.ticket }
  }

  await showFrame(page, 22)
  await startFilm(page, mobile)
  const { result, sent, trace } = await speak(page, name, mobile, 'bowl')
  assert.ok(sent.time >= 22 && sent.time < 24, trace)
  assert.equal(result.outcome, 'answered', trace)
  assert.equal(result.source, 'narration', trace)
  assert.equal(result.reply, 'He offers it to her. She takes the bowl.', trace)
  validateWav(result.audio, 'Synthesized reply')
  await page.waitForFunction(reply => document.querySelector('#reply').textContent.trim().startsWith(reply), result.reply)
  if (mobile) {
    await page.locator('#hear').waitFor({state: 'visible'})
    assert.equal(await page.evaluate(() => window.spokenCheck.blocked), 1, trace)
    await pressed(page.locator('#hear'), mobile)
  }
  await page.waitForFunction(() => window.spokenCheck.ended === 1)
  const audio = await page.evaluate(() => window.spokenCheck)
  assert.equal(audio.attempts, mobile ? 2 : 1, trace)
  assert.equal(audio.started, 1, trace)
  assert.equal(audio.state, 'running', trace)
  assert.equal(audio.pausedDuringReply, true, trace)
  assert.ok(audio.duration > 0.4, trace)
  await page.waitForFunction(time => {
    const video = document.querySelector('#film')
    return !video.paused && video.currentTime > time + 0.2
  }, sent.time)
  return { trace, turnTicket: result.ticket }
}

async function run() {
  assert.ok(['127.0.0.1', 'localhost'].includes(watch.hostname), 'Use a local Unspoiled server for this check')
  const status = await fetch(new URL('/voice/status', watch))
  assert.ok(status.ok && (await status.json()).microphone, 'Start Unspoiled with the local Whisper model first')
  const directory = mkdtempSync(join(tmpdir(), 'unspoiled-spoken-browser-'))
  try {
    prepareRecordings(directory)
    for (const [profile, mobile] of [['Desktop Edge', false], ['Pixel 7', true]]) {
      for (const name of Object.keys(commands)) {
        const browser = await chromium.launch({
          executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
          args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${join(directory, `${name}.wav`)}%noloop`],
        })
        try {
          const page = await browser.newPage({...devices[profile], permissions: ['microphone'], reducedMotion: 'reduce'})
          page.setDefaultTimeout(60000)
          const pageErrors = []
          page.on('pageerror', error => pageErrors.push(error.message))
          await page.addInitScript(observeAudio, {blockReply: mobile && name === 'ask'})
          page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
          assert.equal((await page.goto(watch.href)).status(), 200)
          await page.locator('#spoken').check()
          assert.equal(await page.evaluate(() => navigator.maxTouchPoints > 0), mobile)
          await page.waitForFunction(() => {
            const video = document.querySelector('#film')
            return video.readyState >= HTMLMediaElement.HAVE_METADATA && !document.querySelector('#talk').disabled
          })
          const playback = page.waitForResponse(res => {
            if (new URL(res.url()).pathname !== '/voice/event') return false
            const event = res.request().postDataJSON()
            return !!event.ticket && event.event === commands[name].action
          })
          const [{trace, turnTicket}, outcome] = await Promise.all([verifyCommand(page, name, mobile), playback])
          assert.equal(outcome.status(), 200)
          assert.equal(outcome.request().postDataJSON().status, mobile && name === 'ask' ? 'blocked' : 'done')
          // Chromium can leave the DevTools body pending for keepalive requests.
          // Verify the ticket on the wire and inspect the joined trace in Sentry.
          assert.ok(turnTicket)
          assert.equal(outcome.request().postDataJSON().ticket, turnTicket)
          assert.equal(await page.evaluate(() => window.spokenCheck.opens), 1)
          assert.deepEqual(pageErrors, [])
          console.log(`${profile} emulation on Linux Chromium ${trace}`)
        } catch (error) {
          throw new Error(`${profile} emulation failed for ${name}`, {cause: error})
        } finally {
          await browser.close()
        }
      }
    }
  } finally {
    rmSync(directory, {recursive: true, force: true})
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
