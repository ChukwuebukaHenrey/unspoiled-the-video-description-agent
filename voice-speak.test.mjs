import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import test from 'node:test'
import {promisify} from 'node:util'
import {canSpeak, speakReply} from './voice-speak.mjs'

const execute = promisify(execFile)

test('rejects invalid and already canceled replies', async () => {
  for (const text of [null, '', '    ', 'x'.repeat(361), 'Two\nlines', '<speak>Hello</speak>', '[direction]']) {
    await assert.rejects(speakReply(text), {name: 'TypeError'})
  }
  await assert.rejects(speakReply('The room is quiet.', {
    signal: AbortSignal.abort()
  }), {name: 'AbortError'})
})

test('reports an unavailable speech process without exposing worker details', async () => {
  const moduleUrl = new URL('./voice-speak.mjs', import.meta.url).href
  await execute(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import {speakReply} from ${JSON.stringify(moduleUrl)}
    await assert.rejects(speakReply('The room is quiet.'), {message: 'Speech unavailable'})
  `], {env: {PATH: ''}, timeout: 5000})
})

test('cancels active and waiting work, then returns a real Heart WAV', {
  skip: !canSpeak() && 'Local Kokoro assets are unavailable',
  timeout: 25_000
}, async t => {
  const active = new AbortController()
  const waiting = new AbortController()
  const canceledActive = speakReply('A woman turns toward the window.', {signal: active.signal})
  const canceledWaiting = speakReply('The room is quiet.', {signal: waiting.signal})
  const start = performance.now()
  const reply = speakReply('A man lifts a telephone receiver to his ear.')
  await assert.rejects(speakReply('She opens a drawer.'), {message: 'Speech busy'})

  const canceled = Promise.all([
    assert.rejects(canceledActive, {name: 'AbortError'}),
    assert.rejects(canceledWaiting, {name: 'AbortError'})
  ])
  waiting.abort()
  active.abort()
  await canceled

  const wave = await reply
  const elapsed = performance.now() - start
  assert.equal(wave.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wave.toString('ascii', 8, 12), 'WAVE')
  assert.equal(wave.readUInt16LE(22), 1)
  assert.equal(wave.readUInt32LE(24), 24000)
  assert.equal(wave.readUInt16LE(34), 16)
  const seconds = wave.readUInt32LE(40) / 48000
  assert.ok(seconds > 1 && seconds < 5)
  assert.ok(wave.subarray(44).some(byte => byte !== 0))
  t.diagnostic(`Telephone reply took ${Math.round(elapsed)} ms for ${seconds.toFixed(2)} s of audio`)

  const warmStart = performance.now()
  await speakReply('The room is quiet.')
  t.diagnostic(`Warm short reply took ${Math.round(performance.now() - warmStart)} ms`)
})
