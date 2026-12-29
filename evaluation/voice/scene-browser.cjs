const assert = require('node:assert/strict')
const { basename, resolve } = require('node:path')
const { chromium } = require('../accessibility/node_modules/playwright')

const watch = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const movie = resolve(__dirname, '../../data/sample/modes/adaptive-heart.mp4')
const localTitle = basename(movie)
const holding = 'What is she holding?'
const recap = 'What just happened?'
const bowlRecap = 'He offers it to her. She takes the bowl.'

const routeOf = value => new URL(value.url()).pathname
const at = (value, expected) => Math.abs(value - expected) < 0.04

function trace(result, label) {
  assert.match(result.trace, /^[a-f0-9]{32}$/i, label)
  console.log(`${label} trace ${result.trace}`)
}

async function resultOf(response, label) {
  const result = await response.json()
  trace(result, label)
  assert.equal(response.status(), 200, result.error)
  return result
}

async function waitForFrame(page, seconds, local = true) {
  await page.waitForFunction(({seconds, local}) => {
    const film = document.querySelector('video#film')
    return film.currentSrc.startsWith('blob:') === local && film.paused && !film.seeking &&
      film.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && film.videoWidth > 0 &&
      Math.abs(film.currentTime - seconds) < 0.04
  }, {seconds, local})
}

async function seek(page, seconds, local = true) {
  await page.locator('#film').evaluate((film, seconds) => { film.currentTime = seconds }, seconds)
  await waitForFrame(page, seconds, local)
}

async function submit(page, text) {
  const input = page.locator('#command')
  await input.fill(text)
  await input.press('Enter')
}

async function waitForReply(page, reply) {
  await page.waitForFunction(reply => document.querySelector('#reply').textContent.trim() === reply &&
    document.querySelector('#talk').dataset.phase === 'idle', reply)
}

async function question(page, text, {item, time, share = false, frame = false, label}) {
  const pending = [page.waitForResponse(response => routeOf(response) === '/voice/turn')]
  if (frame) pending.push(page.waitForResponse(response => routeOf(response) === '/voice/frame'))
  const [initial, follow] = await Promise.all([...pending, submit(page, text)])
  const parameters = initial.request().postDataJSON()
  const {player,context,playbackId,seekCount,...turn}=parameters
  assert.match(playbackId,/^[a-f0-9-]{36}$/)
  assert.ok(Number.isInteger(seekCount))
  assert.deepEqual(turn, {item, time: parameters.time, spoken: false, hasLocal: true, permitFrame: share, permitCaptions:false, text})
  assert.deepEqual(Object.keys(player).sort(), ['descriptions','duration','hasLocal','muted','playing','rate','share','spoken','volume'])
  assert.equal(player.playing,false)
  assert.equal(player.share,share)
  if(context)assert.match(context,/^[a-f0-9-]{36}$/)
  assert.ok(at(parameters.time, time), `Expected ${time}s, received ${parameters.time}s`)
  const first = await resultOf(initial, label)
  if (!frame) {
    await waitForReply(page, first.reply)
    return first
  }
  assert.equal(first.action, 'frame')
  const {image, ...still} = follow.request().postDataJSON()
  assert.deepEqual(still, {...parameters, at: parameters.time, ticket: first.ticket})
  const jpeg = Buffer.from(image, 'base64')
  assert.ok(jpeg.length > 1024 && jpeg.length < 165000)
  assert.equal(jpeg.readUInt16BE(0), 0xffd8)
  assert.equal(jpeg.readUInt16BE(jpeg.length - 2), 0xffd9)
  const dimensions = await page.evaluate(async encoded => {
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], {type: 'image/jpeg'}))
    const dimensions = {width: bitmap.width, height: bitmap.height}
    bitmap.close()
    return dimensions
  }, image)
  assert.ok(dimensions.width > 0 && dimensions.width <= 448 && dimensions.height > 0 && dimensions.height <= 448)
  const answer = await resultOf(follow, 'Consented still')
  assert.equal(answer.trace, first.trace, 'The still should continue the original turn trace')
  await waitForReply(page, answer.reply)
  return answer
}

function checkPrivacy(requests, frameCount) {
  assert.equal(requests.filter(request => routeOf(request) === '/voice/frame').length, frameCount)
  for (const request of requests) {
    const url = new URL(request.url())
    if (!['http:', 'https:'].includes(url.protocol)) continue
    assert.equal(url.origin, watch.origin)
    assert.equal(url.search, '', 'Request leaked data in a query string')
    if (request.method() === 'GET') continue
    assert.equal(request.method(), 'POST')
    assert.ok(['/voice/turn', '/voice/event', '/voice/frame'].includes(url.pathname), `Unexpected upload to ${url.pathname}`)
    assert.match(request.headers()['content-type'], /^application\/json\b/)
    const raw = request.postData()
    assert.ok(!raw.includes(localTitle), 'A request included the local movie filename')
    const body = JSON.parse(raw)
    const allowed = url.pathname === '/voice/event' ? ['event', 'status', 'ticket', 'context'] :
      ['playbackId','seekCount','item', 'time', 'spoken', 'hasLocal', 'permitFrame', 'permitCaptions','context','player','text', ...(url.pathname === '/voice/frame' ? ['ticket', 'at', 'image'] : [])]
    assert.ok(Object.keys(body).every(key => allowed.includes(key)), `Unexpected upload field at ${url.pathname}`)
  }
}

async function cancelOnSeek(page) {
  const arrived = Promise.withResolvers()
  const release = Promise.withResolvers()
  const delivered = Promise.withResolvers()
  // Hold a real server answer until the film is seeking at a different position.
  const handler = async route => {
    try {
      const upstream = await route.fetch({timeout: 20000})
      const result = await upstream.json()
      arrived.resolve(result)
      await release.promise
      await route.fulfill({response: upstream})
    } catch (error) {
      arrived.reject(error)
    } finally {
      delivered.resolve()
    }
  }
  await page.route('**/voice/turn', handler, {times: 1})
  try {
    await seek(page, 22, false)
    await Promise.all([
      page.waitForRequest(request => routeOf(request) === '/voice/turn'),
      submit(page, recap),
    ])
    const delayed = await arrived.promise
    trace(delayed, 'Delayed scene answer')
    assert.equal(delayed.reply, bowlRecap)
    assert.equal(await page.locator('#talk').getAttribute('data-phase'), 'wait')
    const [cancellation] = await Promise.all([
      page.waitForEvent('requestfailed', request => routeOf(request) === '/voice/turn'),
      (async () => {
        await seek(page, 12, false)
        await waitForReply(page, 'Cancelled.')
        release.resolve()
        await delivered.promise
      })(),
    ])
    assert.match(cancellation.failure().errorText, /aborted/i)
    await waitForReply(page, 'Cancelled.')
  } finally {
    // Also settle the paused route when an assertion fails.
    release.resolve()
    await page.unroute('**/voice/turn', handler)
  }
}

async function run() {
  assert.ok(['127.0.0.1', 'localhost'].includes(watch.hostname), 'Use a local Unspoiled server for this check')
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(80000)
    const requests = []
    const errors = []
    page.on('request', request => requests.push(request))
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
    assert.equal((await page.goto(watch.href)).status(), 200)
    await page.locator('#spoken').uncheck()
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'), page.locator('#choose').click(),
    ])
    await chooser.setFiles(movie)
    await waitForFrame(page, 0)
    await seek(page, 21.3)
    assert.equal(await page.locator('#library').inputValue(), 'local')
    assert.equal(await page.locator('#share').isChecked(), false)

    const off = await question(page, holding, {item: 'local', time: 21.3, label: 'Without consent'})
    assert.equal(off.outcome, 'unknown')
    assert.match(off.reply, /share current frame/i)
    checkPrivacy(requests, 0)

    await page.locator('#share').check()
    const future = await question(page, 'What happens next?', {item: 'local', time: 21.3, share: true, label: 'Future question'})
    assert.equal(future.outcome, 'spoiler')
    assert.match(future.reply, /up to this point/i)
    checkPrivacy(requests, 0)

    const visible = await question(page, holding, {item: 'local', time: 21.3, share: true, frame: true, label: 'Visual question'})
    assert.equal(visible.source, 'vision', `Expected an answer from the shared still. ${visible.reply}`)
    assert.equal(visible.outcome, 'answered')
    assert.match(visible.reply, /\bbowl\b/i)
    await waitForFrame(page, 21.3)
    checkPrivacy(requests, 1)

    await seek(page, 11.3)
    await waitForReply(page, 'Moved to 0:11.')

    await page.locator('#library').selectOption('bowl')
    await waitForFrame(page, 0, false)
    await seek(page, 22, false)
    const later = await question(page, recap, {item: 'bowl', time: 22, label: 'Scene before rewind'})
    assert.equal(later.source, 'narration')
    assert.equal(later.reply, bowlRecap)
    const recent = await question(page, holding, {item: 'bowl', time: 22, label: 'Recent object'})
    assert.equal(recent.source, 'narration')
    assert.equal(recent.reply, 'She takes the bowl.')
    await page.locator('#back').click()
    await waitForFrame(page, 12, false)
    const earlier = await question(page, recap, {item: 'bowl', time: 12, label: 'Scene after rewind'})
    assert.equal(earlier.source, 'narration')
    assert.equal(earlier.reply, 'He crouches by the fire.')
    await waitForFrame(page, 12, false)

    await cancelOnSeek(page)
    // Both clips originally elicited made-up postures before the first cue ended.
    for (const [item, time, text, subject] of [
      ['meadow', 2, recap, /\brabbit\b/i],
      ['telephone', 10, 'What do you see?', /\bperson\b/i],
    ]) {
      await page.locator('#library').selectOption(item)
      await waitForFrame(page, 0, false)
      await seek(page, time, false)
      const answer = await question(page, text, {item, time, label: item})
      assert.equal(answer.source, 'vision', answer.reply)
      assert.match(answer.reply, subject)
      assert.doesNotMatch(answer.reply, /\bsitting|\blying|\bstanding/i)
      console.log(item, answer.reply)
    }
    checkPrivacy(requests, 1)
    assert.deepEqual(errors, [])
    console.log('Local frame consent, future-question refusal, bowl answer, rewind cutoff, and cancel-on-seek passed.')
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
