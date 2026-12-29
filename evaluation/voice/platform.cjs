const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const { chromium, devices } = require('../accessibility/node_modules/playwright')

const watchUrl = new URL('/watch', process.env.APP_URL || 'http://127.0.0.1:4317')
const axeScript = require.resolve('../accessibility/node_modules/axe-core/axe.min.js')
const localFilm = resolve(__dirname, '../../data/sample/agent/short.mp4')

async function tabTo(page, locator) {
  for (let count = 0; count < 24; count++) {
    if (await locator.evaluate(element => element === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  assert.fail(`Unable to reach ${locator} with Tab`)
}

async function checkLayout(page, widths) {
  const touchControls = ['#talk', '#play', '#back', '#forward', '#command', '#ask button[type="submit"]', '#library', '#choose', 'label:has(#spoken)']
  for (const width of widths) {
    await page.setViewportSize({ width, height: 720 })
    const layout = await page.evaluate(() => ({
      viewport: innerWidth,
      content: document.documentElement.scrollWidth
    }))
    assert.equal(layout.viewport, width, `Layout viewport is not ${width} CSS pixels`)
    assert(layout.content <= width, `Horizontal overflow at ${width} CSS pixels: ${layout.content}`)
    for (const selector of touchControls) {
      const box = await page.locator(selector).boundingBox()
      assert(box?.width >= 44 && box.height >= 44, `${selector} smaller than 44×44 CSS pixels at width ${width}: ${JSON.stringify(box)}`)
    }
  }
}

async function checkAxe(page, label, forcedColors = false) {
  if (!await page.evaluate(() => typeof window.axe !== 'undefined')) {
    await page.addScriptTag({ path: axeScript })
  }
  const { violations, incomplete } = await page.evaluate(async forcedColors => {
    const rules = { 'label-content-name-mismatch': { enabled: true } }
    // Axe mixes author foregrounds with system backgrounds in forced colors.
    if (forcedColors) rules['color-contrast'] = { enabled: false }
    const results = await window.axe.run({ rules })
    return {
      violations: results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) })),
      incomplete: results.incomplete.map(({ id }) => id)
    }
  }, forcedColors)
  console.log(`${label} axe reported ${violations.length} violated rules. Manual checks: ${incomplete.join(', ') || 'none'}.`)
  return violations
}

async function checkForcedContrast(page) {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ forcedColors: 'active', colorScheme })
    const contrast = await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.hidden = true
      probe.style.backgroundColor = 'Canvas'
      document.body.append(probe)
      const channels = color => color.match(/[\d.]+/g).map(Number)
      const canvas = channels(getComputedStyle(probe).backgroundColor)
      probe.remove()

      const luminance = ([red, green, blue]) => {
        const linear = value => {
          const scaled = value / 255
          return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
      }
      return [
        '#edition', '#position', '#frame-info', '#library', '#choose', '#play', '#back', '#forward',
        '#agent-title', '#state', '#talk span', '#mic-hint', '#reply', '#command', '.option', '#help summary'
      ].map(selector => {
        const element = document.querySelector(selector)
        const text = luminance(channels(getComputedStyle(element).color))
        let background = canvas
        for (let node = element; node; node = node.parentElement) {
          const fill = channels(getComputedStyle(node).backgroundColor)
          if (fill.length === 4 && fill[3] === 0) continue
          background = fill
          break
        }
        const fill = luminance(background)
        return { selector, ratio: (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05) }
      })
    })
    assert.deepEqual(contrast.filter(({ ratio }) => !(ratio >= 4.5)), [], `Insufficient contrast in forced ${colorScheme} colors`)
  }
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' })
  console.log('Rendered contrast passed in both light and dark forced palettes.')
}

async function checkWatch(page, mobile) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', d => d.type()==='confirm'&&/^Send (typed commands|microphone recordings|your movie in parts).* to the self-hosted server/.test(d.message()) ? d.accept() : d.dismiss())
  const response = await page.goto(watchUrl.href)
  assert.equal(response.status(), 200)
  const film = page.locator('video#film')
  const input = page.locator('input#command')
  const reply = page.locator('#reply')
  const play = page.locator('#play')
  const choose = page.locator('#choose')
  const spoken = page.getByRole('checkbox', { name: 'Speak replies' })
  const submit = page.locator('#ask button[type="submit"]')
  const activate = async locator => {
    if (mobile) return locator.tap()
    await tabTo(page, locator)
    await page.keyboard.press('Enter')
  }
  const command = async (text, tapSubmit = false) => {
    const previous = await reply.textContent()
    if (mobile) await input.tap()
    else await tabTo(page, input)
    await page.keyboard.press('Control+a')
    await page.keyboard.type(text)
    if (tapSubmit) await submit.tap()
    else await page.keyboard.press('Enter')
    await page.waitForFunction(before => document.querySelector('#reply').textContent !== before &&
      document.querySelector('#talk').dataset.phase === 'idle', previous)
    return (await reply.textContent()).trim()
  }
  const waitForMedia = () => page.waitForFunction(() => {
    const video = document.querySelector('#film')
    return video.readyState >= HTMLMediaElement.HAVE_METADATA && Number.isFinite(video.duration)
  })

  await waitForMedia()
  assert.equal(await page.locator('#library').inputValue(), 'bowl')
  assert.equal(await film.getAttribute('aria-label'), 'By the fire, edited audio description')
  assert.match(await film.evaluate(video => video.currentSrc), /\/sample\/modes\/adaptive-heart\.mp4$/)
  for (const [locator, role, name] of [
    [page.locator('#talk'), 'button', /listen|speak|microphone|voice|talk/i],
    [play, 'button', /play/i],
    [input, 'textbox', /command|question|ask/i],
    [submit, 'button', /ask|send|submit/i],
    [page.locator('#library'), 'combobox', /film|clip|library|video/i],
    [choose, 'button', /file|film|clip|video/i],
    [page.locator('#spoken'), 'checkbox', 'Speak replies']
  ]) {
    assert(await locator.and(page.getByRole(role, { name })).isVisible(), `Missing ${role} named ${name} for ${locator}`)
  }
  if (mobile) {
    assert(await page.evaluate(() => navigator.maxTouchPoints > 0 && /Android.*Pixel 7/.test(navigator.userAgent)))
    await checkLayout(page, [320, devices['Pixel 7'].viewport.width])
  } else {
    assert(await page.evaluate(() => matchMedia('(forced-colors: active)').matches && /Windows.*Edg\//.test(navigator.userAgent)))
    await tabTo(page, play)
    assert(await play.evaluate(element => {
      const style = getComputedStyle(element)
      return element.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2
    }), 'Play requires a visible keyboard focus outline in forced colors')
  }

  assert(!await spoken.isChecked(), 'Spoken replies must default off for screen readers')
  if (mobile) await page.locator('label').filter({ has: spoken }).tap()
  else {
    await tabTo(page, spoken)
    await page.keyboard.press('Space')
  }
  assert(await spoken.isChecked(), 'Unable to turn on spoken replies')
  if(mobile)await page.locator('label').filter({has:spoken}).tap()
  else await page.keyboard.press('Space')
  assert(!await spoken.isChecked(), 'Unable to turn off spoken replies')

  // Hold permission open, cancel it, then simulate an explicit refusal. A
  // pending permission dialog must not leave the player stuck in listening.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise((resolve, reject) => {
      window.rejectMic = () => reject(new DOMException('Denied', 'NotAllowedError'))
    })
  })
  const talk = page.locator('#talk')
  const activateMic = () => mobile ? talk.tap() : page.keyboard.press('Alt+m')
  await activateMic()
  await page.waitForFunction(() => Boolean(window.rejectMic))
  if (mobile) await talk.tap()
  else await page.keyboard.press('Escape')
  await page.evaluate(() => { window.rejectMic(); window.rejectMic = null })
  await page.waitForFunction(() => document.querySelector('#reply').textContent === 'Cancelled.')
  await activateMic()
  await page.waitForFunction(() => Boolean(window.rejectMic))
  await page.evaluate(() => window.rejectMic())
  await page.waitForFunction(() => /permission was denied/i.test(document.querySelector('#reply').textContent))
  assert.equal(await talk.getAttribute('data-phase'), 'idle')

  await activate(play)
  await page.waitForFunction(() => !document.querySelector('#film').paused)
  await play.and(page.getByRole('button', { name: 'Pause', exact: true })).waitFor()
  await command('play the telephone', mobile)
  await page.waitForFunction(() => {
    const video = document.querySelector('#film')
    return document.querySelector('#library').value === 'telephone' && /telephone/.test(video.currentSrc) && !video.paused && video.currentTime > 0.25
  })
  assert.match(await command('pause'), /^Paused at /)
  await page.waitForFunction(() => document.querySelector('#film').paused)
  const pausedAt = await film.evaluate(video => video.currentTime)
  assert.equal(await command('rewind 10 seconds', mobile), 'Back at the beginning.')
  await page.waitForFunction(() => document.querySelector('#film').currentTime === 0)
  assert(pausedAt > 0.25, `Playback did not move before rewinding: ${pausedAt}`)

  const beforeQuestion = await film.evaluate(video => video.currentTime)
  const refusal = await command('What happens at the end?')
  assert.match(refusal, /spoil|future|later|you (?:have|haven't|have not) (?:seen|reached)|what(?:'s| has) (?:happened|played)|up to|so far/i)
  assert.equal(await film.evaluate(video => video.currentTime), beforeQuestion, 'A future question moved playback')

  assert.match(await command('skip forward 60 seconds', mobile), /^End of /)
  await page.waitForFunction(() => {
    const video = document.querySelector('#film')
    return video.currentTime > video.duration - 0.2 && video.currentTime <= video.duration
  })
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), activate(choose)])
  await chooser.setFiles(localFilm)
  await page.waitForFunction(() => document.querySelector('#film').currentSrc.startsWith('blob:'))
  await waitForMedia()
  assert.equal(await page.locator('#file').evaluate(element => element.files[0]?.name), 'short.mp4')
  assert(Math.abs(await film.evaluate(video => video.duration) - 8.583333) < 0.1, 'The selected MP4 failed to load')
  await activate(play)
  await page.waitForFunction(() => {
    const video = document.querySelector('#film')
    return !video.paused && video.currentTime > 0.25
  })
  assert.deepEqual(errors, [])
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  const failures = []
  try {
    for (const [label, profile, mobile] of [
      ['Windows Edge keyboard and forced colors emulation', 'Desktop Edge', false],
      ['Android Pixel 7 touch and 320px layout emulation', 'Pixel 7', true]
    ]) {
      const page = await browser.newPage({
        ...devices[profile],
        forcedColors: mobile ? 'none' : 'active',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
        bypassCSP: true
      })
      page.setDefaultTimeout(15000)
      try {
        await checkWatch(page, mobile)
        console.log(`${label} passed on Linux Chromium.`)
        if (!mobile) await checkForcedContrast(page)
        const violations = await checkAxe(page, label, !mobile)
        if (violations.length) failures.push({ label, violations })
        if (!mobile) {
          await page.emulateMedia({ forcedColors: 'none' })
          const standard = 'Desktop at standard colors'
          const violations = await checkAxe(page, standard)
          if (violations.length) failures.push({ label: standard, violations })
        }
      } catch (error) {
        failures.push({ label, error: error.stack })
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  if (failures.length) throw new Error(JSON.stringify(failures, null, 2))
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
