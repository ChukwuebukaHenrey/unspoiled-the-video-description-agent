// Chromium supplies the synthetic voice at the microphone input. No mock
// transcripts, agent replies or speech output. Run cases serially on CPU.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { existsSync, mkdirSync, writeFileSync } = require('node:fs')
const { resolve, join, delimiter } = require('node:path')
const { chromium, devices } = require('../accessibility/node_modules/playwright')

const root = resolve(__dirname, '../..')
const fixtures = join(root, '.local/voice-asr/companion')
const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const cases = [
  {name: 'why', profile: 'Desktop Edge', prompt: 'Why?', heard: /\bwhy\b/i, outcome: 'unknown', reply: /why|motive|reason/i},
  {name: 'dialogue', profile: 'Pixel 7', prompt: 'What did she say?', heard: /what did she say/i, outcome: 'answered', source: 'dialogue', reply: /thank you/i},
  {name: 'time', profile: 'Desktop Edge', prompt: 'How much time is left?', heard: /how much time is left/i, outcome: 'answered', source: 'app', reply: /seconds? left/i},
  {name: 'outside', profile: 'Pixel 7', prompt: 'What is the weather in Lagos?', heard: /weather/i, outcome: 'outside', reply: /movie|player|film|scene/i},
  {name: 'clear', profile: 'Pixel 7', prompt: 'Clear context.', heard: /clear context/i, action: 'clear', reply: /context cleared/i},
]

function prepare({name, prompt}) {
  const original = join(fixtures, name + '-heart.wav')
  const microphone = join(fixtures, name + '-mic.wav')
  if (!existsSync(microphone)) {
    const env = {...process.env, PYTHONPATH: [join(root, '.deps'), process.env.PYTHONPATH].filter(Boolean).join(delimiter)}
    execFileSync('python3', ['-B', 'natural.py', original, prompt, 'heart'], {cwd: root, env})
    execFileSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', '-i', original,
      '-af', 'adelay=500,apad=pad_dur=3', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', microphone])
  }
  return microphone
}

function observePlayback() {
  const play = AudioBufferSourceNode.prototype.start
  window.replyEvents = []
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer?.duration > .25) {
      const event = {paused: document.querySelector('#film').paused, ended: false,
        duration: this.buffer.duration, audible: this.buffer.getChannelData(0).some(x => Math.abs(x) > .01)}
      window.replyEvents.push(event)
      this.addEventListener('ended', () => { event.ended = true }, {once: true})
    }
    return play.apply(this, args)
  }
}

const route = (response, path) => new URL(response.url()).pathname === path
async function setHandoff(page) {
  await page.locator('#spoken').uncheck()
  await page.locator('#command').fill('What did he give her?')
  const [res] = await Promise.all([page.waitForResponse(r => route(r, '/voice/turn')), page.locator('#command').press('Enter')])
  const data = await res.json()
  console.log('Typed handoff trace', data.trace)
  assert.match(data.reply, /bowl/i)
  assert.ok(data.context)
  await page.waitForFunction(() => document.querySelector('#talk').dataset.phase === 'idle')
  await page.locator('#spoken').check()
  return data.context
}

async function verify(c) {
  const microphone = prepare(c)
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + microphone + '%noloop'],
  })
  try {
    const page = await browser.newPage({...devices[c.profile], permissions: ['microphone'], reducedMotion: 'reduce'})
    page.setDefaultTimeout(60000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(observePlayback)
    page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
    assert.equal((await page.goto(watch.href)).status(), 200)
    await page.locator('#spoken').check()
    await page.waitForFunction(() => document.querySelector('#film').readyState >= 2)
    await page.locator('#film').evaluate(v => { v.currentTime = 22 })
    await page.waitForFunction(() => !document.querySelector('#film').seeking)
    const context = ['why','clear'].includes(c.name) ? await setHandoff(page) : undefined
    const events = []
    page.on('response', r => {
      if (route(r, '/voice/event') && r.ok()) events.push(r.request().postDataJSON())
    })
    const [response] = await Promise.all([
      page.waitForResponse(r => route(r, '/voice/turn')),
      c.profile === 'Pixel 7' ? page.locator('#talk').tap() : page.keyboard.press('Alt+m'),
    ])
    const sent = response.request().postDataJSON()
    const result = await response.json()
    console.log(c.profile, c.name, 'trace', result.trace, JSON.stringify({heard: result.heard, reply: result.reply, error: result.error}))
    assert.equal(response.status(), 200, result.error)
    assert.match(result.trace, /^[0-9a-f]{32}$/)
    assert.equal(sent.text, undefined)
    assert.equal(sent.spoken, true)
    assert.equal(sent.item, 'bowl')
    assert.ok(Math.abs(sent.time - 22) < .05)
    const capture = Buffer.from(sent.audio, 'base64')
    assert.equal(capture.readUInt32LE(24), 16000)
    assert.equal(capture.readUInt16LE(22), 1)
    assert.match(result.heard, c.heard)
    assert.equal(result.action, c.action || 'question')
    assert.equal(result.outcome, c.outcome)
    assert.match(result.reply, c.reply)
    if (c.source) assert.equal(result.source, c.source)
    if (c.name === 'why') {
      assert.equal(sent.context, context)
      assert.equal(result.followUp, true)
      assert.match(result.reply, /bowl|offer/i)
    }
    if (c.name === 'time') assert.ok(result.reply.includes(String(Math.ceil(sent.player.duration - sent.time))))
    const wav = Buffer.from(result.audio, 'base64')
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
    assert.equal(wav.readUInt32LE(24), 24000)
    writeFileSync(join(fixtures, c.name + '-reply.wav'), wav, {mode: 0o600})
    await page.waitForFunction(() => window.replyEvents.some(e => e.ended) && document.querySelector('#talk').dataset.phase === 'idle')
    const played = await page.evaluate(() => window.replyEvents)
    assert.equal(played.length, 1)
    assert.ok(played[0].audible && played[0].paused)
    assert.ok(Math.abs(played[0].duration - (wav.length - 44) / 48000) < .05)
    assert.ok(await page.locator('#film').evaluate(v => v.paused && Math.abs(v.currentTime - 22) < .05))
    for (let i = 0; i < 50 && !events.some(e => e.ticket === result.ticket); i++) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(events.some(e => e.ticket === result.ticket && e.event === result.action && e.status === 'done'))
    if (c.name === 'clear') {
      assert.equal(sent.context, context)
      assert.ok(await page.locator('#thread').isHidden())
    }
    assert.deepEqual(errors, [])
    console.log(c.name, 'reply played once for', played[0].duration.toFixed(2), 'seconds')
  } finally { await browser.close() }
}

async function run() {
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(watch.hostname))
  const status = await fetch(new URL('/voice/status', watch))
  assert.ok(status.ok && (await status.json()).microphone, 'Start the app with Whisper installed')
  mkdirSync(fixtures, {recursive: true})
  const failures = []
  const selected = cases.filter(c => !process.argv[2] || c.name === process.argv[2])
  assert.ok(selected.length, 'Unknown spoken test case')
  for (const c of selected) {
    try { await verify(c) }
    catch (error) { console.error(c.name, error.stack); failures.push(c.name) }
  }
  assert.deepEqual(failures, [])
}

run().catch(error => { console.error(error); process.exitCode = 1 })
