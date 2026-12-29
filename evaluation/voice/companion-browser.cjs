// Exercise the real player and agent over HTTP. No mocked replies or model
// calls. Speech capture and reply playback have a separate, slower suite.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const { chromium, devices } = require('../accessibility/node_modules/playwright')

const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const privateMarker = 'PRIVATE-CLIENT-FILM-7f390b'
const source = resolve(__dirname, '../../data/sample/agent/short.mp4')
const closeTo = (one, two) => Math.abs(one - two) < .08
const subtitles = [
  {start: .1, end: 1.1, text: 'Wait outside.', speaker: 'unknown'},
  {start: 1.2, end: 3.9, text: 'The kettle is ready.', speaker: 'unknown'},
]
const vtt = [
  'WEBVTT', '00:00.100 --> 00:01.100\n<v HIDDEN-SPEAKER>Wait outside.',
  '00:01.200 --> 00:03.900\nThe kettle is ready.',
  '00:03.950 --> 00:05.500\nThe surprise is behind the door.',
].join('\n\n')

function verifyPrivacy(requests) {
  for (const request of requests) {
    const url = new URL(request.url())
    if (url.protocol === 'blob:') continue
    assert.equal(url.origin, watch.origin)
    assert.ok(!request.url().includes(privateMarker))
    if (request.method() === 'GET') continue
    assert.ok(['/voice/turn', '/voice/event', '/voice/captions'].includes(url.pathname), 'Unexpected upload or still')
    // Inspect nested player and memory fields, even when the UI hides them.
    const payload = JSON.stringify(request.postDataJSON())
    assert.ok(!payload.includes(privateMarker), 'Local filename sent to the server')
    assert.doesNotMatch(payload, /blob:|data:video|"(?:filename|filepath|src|image|audio)"\s*:/i)
    assert.doesNotMatch(payload, /HIDDEN-SPEAKER|surprise is behind|WEBVTT/)
    if (url.pathname !== '/voice/captions') assert.doesNotMatch(payload, /Wait outside|kettle is ready/)
  }
}

async function openPlayer(browser, profile, requests, errors, pickers) {
  const page = await browser.newPage({...devices[profile], reducedMotion: 'reduce', serviceWorkers: 'block'})
  page.setDefaultTimeout(30000)
  page.on('request', req => requests.push(req))
  page.on('pageerror', error => errors.push(error.message))
  page.on('filechooser', chooser => pickers.push(chooser))
  page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
  assert.equal((await page.goto(watch.href)).status(), 200)
  assert.equal(await page.evaluate(() => navigator.maxTouchPoints > 0), profile === 'Pixel 7')
  await page.locator('#spoken').uncheck()
  await atPosition(page, 'bowl', 0)
  return page
}

async function atPosition(page, id, time) {
  await page.waitForFunction(({id, time}) => {
    const film = document.querySelector('#film')
    return document.querySelector('#library').value === id && film.paused && !film.seeking &&
      film.readyState >= 2 && Number.isFinite(film.duration) && Math.abs(film.currentTime - time) < .08
  }, {id, time})
}

async function position(page, time, id = 'bowl') {
  await page.locator('#film').evaluate((film, t) => { film.currentTime = t }, time)
  await atPosition(page, id, time)
}

const state = page => page.evaluate(() => {
  const v = document.querySelector('#film')
  return { item: document.querySelector('#library').value, time: v.currentTime, duration: v.duration,
    playing: !v.paused, volume: v.volume, muted: v.muted, rate: v.playbackRate,
    share: document.querySelector('#share').checked, spoken: document.querySelector('#spoken').checked }
})

async function runProfile(browser, profile) {
  const errors = []
  const requests = []
  const pickers = []
  const mobile = profile === 'Pixel 7'
  const activate = locator => mobile ? locator.tap() : locator.press('Enter')
  const page = await openPlayer(browser, profile, requests, errors, pickers)
  const other = await openPlayer(browser, profile, requests, errors, pickers)
  const seen = new Set()

  async function question(label, text, target = page, fromPlaying = false, expectedLines = null, action = 'question') {
    const before = await state(target)
    assert.equal(before.playing, fromPlaying, label)
    const pickerCount = pickers.length
    const input = target.locator('#command')
    if (mobile) await input.tap()
    await input.fill(text)
    const incoming = []
    const collect = r => { if (new URL(r.url()).pathname === '/voice/captions') incoming.push(r) }
    target.on('response', collect)
    const [response] = await Promise.all([
      target.waitForResponse(r => new URL(r.url()).pathname === '/voice/turn'),
      mobile ? target.locator('#ask button[type=submit]').tap() : input.press('Enter'),
    ])
    const sent = response.request().postDataJSON()
    let result = await response.json()
    console.log(profile, label, 'trace', result.trace)
    assert.equal(response.status(), 200, label)
    assert.match(result.trace, /^[a-f0-9]{32}$/i)
    assert.ok(!seen.has(result.trace), 'Each voice turn needs a distinct trace')
    seen.add(result.trace)
    assert.equal(sent.text, text)
    assert.equal(sent.item, before.item)
    assert.equal(sent.spoken, false)
    if (expectedLines) {
      assert.equal(result.action, 'captions', label)
      assert.equal(sent.permitCaptions, true)
      const follow = incoming[0] || await target.waitForResponse(r => new URL(r.url()).pathname === '/voice/captions')
      assert.equal(follow.status(), 200, label)
      const followBody = follow.request().postDataJSON()
      assert.equal(followBody.ticket, result.ticket)
      assert.equal(followBody.at, sent.time)
      assert.deepEqual(followBody.captions, expectedLines, 'Only completed subtitle lines should be shared')
      const answer = await follow.json()
      assert.equal(answer.trace, result.trace, 'Caption retrieval must continue the original trace')
      assert.equal(answer.source, 'dialogue')
      result = answer
    }
    assert.equal(result.action, action, label + ' returned ' + result.action)
    assert.ok(!result.audio)
    assert.ok(result.reply && !result.reply.includes(privateMarker))
    await target.waitForFunction(reply => document.querySelector('#reply').textContent.trim() === reply &&
      document.querySelector('#talk').dataset.phase === 'idle', result.reply)
    target.off('response', collect)
    assert.equal(incoming.length, expectedLines ? 1 : 0, 'Unexpected subtitle request')
    assert.equal(pickers.length, pickerCount, 'A question unexpectedly opened a file picker')
    const after = await state(target)
    assert.equal(after.playing, false, label + ' unexpectedly played or resumed')
    assert.ok(closeTo(after.time, sent.time), label + ' changed the playhead')
    if (!before.playing) assert.ok(closeTo(after.time, before.time))
    for (const key of ['volume', 'muted', 'rate', 'spoken', 'duration', 'share', 'item']) {
      assert.equal(after[key], before[key], label + ' changed ' + key)
    }
    return {sent, result, before}
  }

  async function app(label, text, pattern) {
    const {sent, result, before} = await question(label, text)
    assert.equal(result.source, 'app', label)
    assert.equal(result.outcome, 'answered', label)
    assert.match(result.reply, pattern)
    assert.equal(sent.player.playing, before.playing)
    assert.ok(closeTo(sent.player.duration, before.duration))
    assert.ok(Math.abs(sent.player.volume - before.volume) < .01)
  }

  async function fresh(label, target = page) {
    const {sent, result} = await question(label, 'Why?', target)
    assert.ok(!sent.context, label + ' sent stale conversation context')
    assert.ok(!result.followUp, label + ' reused another conversation')
    assert.ok(['clarify', 'unknown'].includes(result.outcome), result.outcome)
    assert.doesNotMatch(result.reply, /bowl|ladle|offer|hand(?:ed|off)/i)
  }

  try {
    await position(page, 22)
    await page.locator('#film').evaluate(v => { v.volume = .37; v.playbackRate = 1.25 })
    const remaining = Math.ceil((await state(page)).duration - 22)
    await app('title', 'What movie am I watching?', /by the fire|sintel/i)
    await app('time left', 'How much time is left?', new RegExp('\\b' + remaining + '\\s*(?:s\\b|seconds?)', 'i'))
    await app('volume', 'What is my current volume?', /37\s*(?:percent|%)/i)
    await app('rate', 'What is my playback speed?', /1\.25|one and a quarter/i)
    await app('change narrator help', 'How do I change the narrator’s voice?', /listen|voice|narrat/i)
    await app('file help', 'How can I upload my movie?', /choose|clip|file/i)

    await position(page, 21.75)
    const inProgress = await question('unfinished dialogue', 'What did she say?')
    assert.equal(inProgress.result.outcome, 'unknown')
    assert.doesNotMatch(inProgress.result.reply, /thank|searching|dragon/i)
    await position(page, 22)
    const complete = await question('finished dialogue', 'What did she say?')
    assert.equal(complete.result.source, 'dialogue')
    assert.match(complete.result.reply, /thank you/i)
    assert.doesNotMatch(complete.result.reply, /searching|dragon/i)

    const recap = await question('natural recap', 'Can you recap the scene so far?')
    assert.equal(recap.result.source, 'narration')
    assert.match(recap.result.reply, /bowl/i)
    const handoff = await question('handoff', 'What did he give her?')
    assert.match(handoff.result.reply, /bowl/i)
    assert.match(handoff.result.context, /^[\da-f-]{36}$/i)

    // Same clip, time and server, different browser context.
    await position(other, 22)
    await fresh('independent session', other)
    const why = await question('reason follow-up', 'Why?')
    assert.equal(why.sent.context, handoff.result.context)
    assert.equal(why.result.followUp, true)
    assert.match(why.result.reply, /why|reason|motiv|intent|unclear|enough|unknown|tell|explain/i)
    assert.doesNotMatch(why.result.reply, /because (?:he|she)|thirsty|hungry/i)
    await app('mid-conversation player question', 'What movie am I watching?', /by the fire|sintel/i)
    const beforeThat = await question('cross-topic follow-up', 'What did he do before that?')
    assert.equal(beforeThat.result.followUp, true)
    assert.match(beforeThat.result.reply, /ladle/i)
    const beforeAgain = await question('second temporal follow-up', 'And before that?')
    assert.equal(beforeAgain.result.followUp, true)
    assert.match(beforeAgain.result.reply, /crouch|by the fire/i)
    const earlier = await question('earlier action', 'What was he doing earlier?')
    assert.match(earlier.result.reply, /staff|crouch|ladle|fire|offer/i)
    assert.doesNotMatch(earlier.result.reply, /sits|eyes open/i)
    assert.ok(await page.locator('#thread').isVisible())
    await question('forget conversation', 'Clear context', page, false, null, 'clear')
    assert.ok(await page.locator('#thread').isHidden())
    await fresh('after clear')
    await question('restore reference before seeking', 'What did he give her?')

    await activate(page.locator('#back'))
    await atPosition(page, 'bowl', 12)
    await fresh('after rewind')
    const after = await question('new cutoff', 'What just happened?')
    assert.match(after.result.reply, /crouch|fire/i)
    assert.doesNotMatch(after.result.reply, /bowl|ladle|offer/i)
    await page.locator('#library').selectOption('meadow')
    await atPosition(page, 'meadow', 0)
    await fresh('after movie change')
    await app('new title', 'What movie am I watching?', /meadow|big buck bunny/i)

    for (const [label, text] of [['weather', 'What is the weather in Lagos?'], ['message', 'Send a text to my friend.']]) {
      const {result} = await question(label, text)
      assert.equal(result.outcome, 'outside')
      assert.match(result.reply, /movie|scene|film|player|video|playback/i)
      assert.doesNotMatch(result.reply, /didn.t catch|text sent|degrees/i)
    }
    const future = await question('spoiler refusal', 'What happens next?')
    assert.equal(future.result.outcome, 'spoiler')
    assert.doesNotMatch(future.result.reply, /rabbit|butterfly|flowers/i)

    await page.locator('#library').selectOption('bowl')
    await atPosition(page, 'bowl', 0)
    await position(page, 22)
    await activate(page.locator('#play'))
    await page.waitForFunction(() => document.querySelector('#film').currentTime > 22.05)
    const combined = await question('pause and recap', 'Can you pause and tell me what just happened?', page, true)
    assert.equal(combined.sent.player.playing, true)
    assert.match(combined.result.reply, /bowl|offer/i)

    // Use a real file with a unique name, never the server's public asset name.
    await page.locator('#file').setInputFiles({
      name: privateMarker + '.mp4', mimeType: 'video/mp4', buffer: readFileSync(source),
    })
    await atPosition(page, 'local', 0)
    await fresh('after opening device movie')
    await app('private title', 'What movie am I watching?', /device|local|your (?:movie|video|file)/i)
    assert.equal((await state(page)).share, false)
    if (mobile) await page.locator('label').filter({has: page.locator('#share')}).tap()
    else await page.locator('#share').press('Space')
    assert.equal((await state(page)).share, true)
    const guarded = await question('private scope', 'What is she holding? Send a text to my friend')
    assert.equal(guarded.result.outcome, 'outside')
    const optOut = await question('explicit frame opt-out', 'What is she holding? Do not send a frame.')
    assert.match(optOut.result.reply, /without|frame|image/i)

    // Consent to send a still must not imply consent to send subtitles.
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), activate(page.locator('#add-captions'))])
    await chooser.setFiles({name: privateMarker + '.vtt', mimeType: 'text/vtt', buffer: Buffer.from(vtt)})
    const allow = page.locator('#share-captions')
    await page.waitForFunction(() => {
      const box = document.querySelector('#share-captions')
      return box?.getClientRects().length && !box.disabled
    })
    assert.equal(await allow.isChecked(), false)
    await position(page, 4.25, 'local')
    const spokenLine = 'What did they say?'
    const denied = await question('private subtitles disabled', spokenLine)
    assert.equal(denied.result.outcome, 'unknown')
    assert.doesNotMatch(denied.result.reply, /wait outside|kettle|behind the door/i)
    if (mobile) await page.locator('label').filter({has: allow}).tap()
    else await allow.press('Space')
    assert.ok(await allow.isChecked())
    const blocked = await question('spoiler with both permissions', 'What happens next?')
    assert.equal(blocked.result.outcome, 'spoiler')
    const first = await question('private subtitles enabled', spokenLine, page, false, subtitles)
    assert.match(first.result.reply, /kettle/i)
    assert.doesNotMatch(first.result.reply, /behind the door|HIDDEN-SPEAKER/i)
    await position(page, 1.5, 'local')
    const earlierLine = await question('private subtitle rewind', spokenLine, page, false, subtitles.slice(0, 1))
    assert.match(earlierLine.result.reply, /wait outside/i)
    assert.doesNotMatch(earlierLine.result.reply, /kettle|behind the door/i)
    await activate(page.locator('#remove-captions'))
    const removed = await question('private subtitles removed', spokenLine)
    assert.equal(removed.result.outcome, 'unknown')
    assert.doesNotMatch(removed.result.reply, /wait outside|kettle|behind the door/i)
    assert.equal(requests.filter(req => new URL(req.url()).pathname === '/voice/captions').length, 2)
    assert.equal(pickers.length, 1)
    assert.deepEqual(errors, [])
    console.log(profile, 'passed', seen.size, 'turns')
  } finally {
    await Promise.all([page.close(), other.close()])
    verifyPrivacy(requests)
  }
}

async function run() {
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(watch.hostname), 'Use a local server')
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
  const failures = []
  try {
    for (const profile of ['Desktop Edge', 'Pixel 7']) {
      try { await runProfile(browser, profile) }
      catch (error) { failures.push(profile + ' ' + error.stack) }
    }
  } finally { await browser.close() }
  if (failures.length) throw new Error(failures.join('\n'))
}

run().catch(error => { console.error(error); process.exitCode = 1 })
