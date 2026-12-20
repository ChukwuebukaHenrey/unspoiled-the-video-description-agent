const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {readFileSync, mkdtempSync, rmSync} = require('node:fs')
const {createServer} = require('node:http')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {chromium} = require('../accessibility/node_modules/playwright')

const moduleCode = readFileSync(join(__dirname, '../../public/voice-mic.js'))
const harness = `<!doctype html>
<button id="start">Listen</button><button id="stop">Stop</button><button id="cancel">Cancel</button>
<script type="module">
 import {startMic} from '/voice-mic.js'
 window.trackStates = []
 window.levels = []
 window.opens = 0
 window.readies = 0
 window.closes = 0
 window.worklets = 0
 const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
 navigator.mediaDevices.getUserMedia = async settings => {
  window.opens++
  const stream = await getUserMedia(settings)
  window.trackStates = stream.getTracks()
  if (window.deferPermission) {
   await new Promise(resolve => { window.releasePermission = resolve })
  }
  return stream
 }
 const AudioContext = window.AudioContext
 window.AudioContext = class extends AudioContext {
  close() { window.closes++; return super.close() }
 }
 const AudioWorkletNode = window.AudioWorkletNode
 window.AudioWorkletNode = class extends AudioWorkletNode {
  constructor(...args) { super(...args); window.worklets++ }
 }
 document.querySelector('#start').onclick = () => {
  window.capture = startMic({
   onReady: () => window.readies++,
   onLevel: level => window.levels.push(level),
  })
  window.outcome = window.capture.result.then(async blob => {
   const wav = new DataView(await blob.arrayBuffer())
   let peak = 0
   for (let i = 44; i < wav.byteLength; i += 2) {
    peak = Math.max(peak, Math.abs(wav.getInt16(i, true)))
   }
   return {
    type: blob.type,
    tag: String.fromCharCode(...new Uint8Array(wav.buffer, 0, 4)),
    format: wav.getUint16(20, true),
    channels: wav.getUint16(22, true),
    rate: wav.getUint32(24, true),
    depth: wav.getUint16(34, true),
    seconds: (wav.byteLength - 44) / 32000,
    peak,
   }
  }, error => ({error: error.name}))
 }
 document.querySelector('#stop').onclick = () => window.capture.stop()
 document.querySelector('#cancel').onclick = () => window.capture.cancel()
</script>`

async function run() {
 const server = createServer((request, response) => {
  if (request.url === '/') {
   response.writeHead(200, {'Content-Type': 'text/html'})
   response.end(harness)
  } else if (request.url === '/voice-mic.js') {
   response.writeHead(200, {'Content-Type': 'text/javascript'})
   response.end(moduleCode)
  } else {
   response.writeHead(404).end()
  }
 })
 const fixtures = mkdtempSync(join(tmpdir(), 'unspoiled-mic-'))
 const narration = join(__dirname, '../../data/sample/agent/short-voice.m4a')
 const speech = join(fixtures, 'speech.wav')
 const silence = join(fixtures, 'silence.wav')
 const wavOptions = ['-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le']
 try {
  execFileSync('ffmpeg', ['-v', 'error', '-i', narration,
   '-af', 'atrim=start=5.05:end=8.45,asetpts=PTS-STARTPTS,apad=pad_dur=5', ...wavOptions, speech])
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono',
   '-t', '6', ...wavOptions, silence])
  await new Promise((resolve, reject) => {
   server.once('error', reject)
   server.listen(0, '127.0.0.1', resolve)
  })
  const url = `http://127.0.0.1:${server.address().port}/`

  const withBrowser = async (input, test) => {
   const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${input}`],
   })
   try {
    await test(browser)
   } finally {
    await browser.close()
   }
  }

  const withPage = async (browser, test, {permission = 'granted'} = {}) => {
   const context = await browser.newContext({permissions: permission === 'granted' ? ['microphone'] : []})
   try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    if (permission === 'denied') {
     const cdp = await browser.newBrowserCDPSession()
     const {browserContextIds: [browserContextId]} = await cdp.send('Target.getBrowserContexts')
     await cdp.send('Browser.setPermission', {
      browserContextId, origin: new URL(url).origin, permission: {name: 'microphone'}, setting: 'denied',
     })
    }
    await page.goto(url)
    assert.equal(await page.evaluate(() => window.opens), 0)
    await test(page)
    assert.deepEqual(errors, [])
   } finally {
    await context.close()
   }
  }

  async function checkStopped(page, {track = true, readies = 1} = {}) {
   assert.deepEqual(await page.evaluate(() => ({
    tracks: window.trackStates.map(track => track.readyState),
    opens: window.opens,
    closes: window.closes,
    readies: window.readies,
   })), {tracks: track ? ['ended'] : [], opens: 1, closes: 1, readies})
  }

  async function checkWav(page, expectedWorklets) {
   const {seconds, peak, ...format} = await page.evaluate(() => window.outcome)
   assert.deepEqual(format, {type: 'audio/wav', tag: 'RIFF', format: 1, channels: 1, rate: 16000, depth: 16})
   assert.ok(seconds > 0.15 && seconds < 4.8, `Expected a short utterance, got ${seconds} seconds`)
   assert.ok(peak > 1000, `Expected a voiced signal, got PCM peak ${peak}`)
   assert.equal(await page.evaluate(() => window.worklets), expectedWorklets)
   assert.ok(await page.evaluate(() => window.levels.length && window.levels.every(x => x >= 0 && x <= 1)))
   await checkStopped(page)
  }

  await withBrowser(speech, async browser => {
   await withPage(browser, async page => {
    await page.click('#start')
    await checkWav(page, 1)
   })
   await withPage(browser, async page => {
    await page.evaluate(() => { window.AudioWorkletNode = undefined })
    await page.click('#start')
    await page.waitForFunction(() => window.levels.filter(level => level > 0.05).length >= 8)
    await page.click('#stop')
    await checkWav(page, 0)
   })
   await withPage(browser, async page => {
    await page.click('#start')
    assert.deepEqual(await page.evaluate(() => window.outcome), {error: 'NotAllowedError'})
    await checkStopped(page, {track: false, readies: 0})
   }, {permission: 'denied'})
   await withPage(browser, async page => {
    await page.evaluate(() => { window.deferPermission = true })
    await page.click('#start')
    await page.waitForFunction(() => Boolean(window.releasePermission))
    await page.click('#cancel')
    assert.deepEqual(await page.evaluate(() => window.outcome), {error: 'AbortError'})
    await page.evaluate(() => window.releasePermission())
    await page.waitForFunction(() => window.trackStates[0].readyState === 'ended')
    await checkStopped(page, {readies: 0})
   })
  })
  await withBrowser(silence, browser => withPage(browser, async page => {
   await page.click('#start')
   assert.deepEqual(await page.evaluate(() => window.outcome), {error: 'NoSpeechError'})
   await checkStopped(page)
  }))
  console.log('Microphone worklet, fallback, permission denial, cancellation, silence and WAV checks passed.')
 } finally {
  if (server.listening) await new Promise(resolve => server.close(resolve))
  rmSync(fixtures, {recursive: true, force: true})
 }
}

run().catch(error => {
 console.error(error)
 process.exitCode = 1
})
