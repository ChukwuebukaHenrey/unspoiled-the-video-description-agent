// Chromium keyboard, accessibility tree and touch checks for the served movie.
// APP_URL defaults to http://127.0.0.1:3000. System assistive technology is separate.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')

const url = new URL('/listen', process.env.APP_URL || 'http://127.0.0.1:3000')
const controls = ['play-film', 'back', 'audio', 'mode', 'voice']
const focusId = page => page.evaluate(() => document.activeElement.id)
const position = page => page.locator('#film').evaluate(video => video.currentTime)
const status = page => page.getByRole('status')
const ready = page => page.waitForFunction(() => {
 const video = document.querySelector('#film')
 return video.readyState >= 1 && document.querySelector('#play-film').getAttribute('aria-disabled') === 'false'
})

async function open(page) {
 await page.goto(url.href, { waitUntil: 'domcontentloaded' })
 await ready(page)
 assert.match(await status(page).textContent(), /^Film ready/)
 for (const selector of ['#agent-listen', '#play-film']) {
  const box = await page.locator(selector).boundingBox()
  assert(box && box.y >= 0 && box.y + box.height <= page.viewportSize().height, `${selector} is below the initial viewport`)
 }
}

async function playingFromStart(page) {
 await page.waitForFunction(() => {
  const video = document.querySelector('#film')
  return !video.paused && video.currentTime > 0
 })
 assert((await position(page)) < 3, 'Playback should start at the beginning')
 assert.doesNotMatch(await status(page).textContent(), /^Film ready/)
 assert(await page.getByRole('button', { name: 'Pause film', exact: true }).isVisible())
}

async function checkTree(page) {
 const session = await page.context().newCDPSession(page)
 const { nodes } = await session.send('Accessibility.getFullAXTree')
 await session.detach()
 const exposed = nodes.filter(node => !node.ignored)
 const find = (role, name) => exposed.find(node => node.role.value === role && node.name?.value === name)
 for (const [role, name] of [
  ['link', 'Skip to film playback'], ['button', 'Play from beginning'], ['button', 'Back 5 seconds'],
  ['switch', 'Audio description'], ['combobox', 'Description mode'], ['combobox', 'Voice'],
  ['Video', 'By the fire, audio description by Heart, adaptive'], ['button', 'play']
 ]) assert(find(role, name), `Missing accessible ${role} ${name}`)
 const description = find('switch', 'Audio description')
 assert.equal(description.properties.find(property => property.name === 'checked').value.value, 'true')
 assert.equal(exposed.filter(node => node.role.value === 'status').length, 1)
}

async function skipToPlayback(page) {
 await page.keyboard.press('Tab')
 assert(await page.getByRole('link', { name: 'Skip to film playback' }).evaluate(link => link === document.activeElement))
 await page.keyboard.press('Enter')
 assert.equal(await focusId(page), 'play-film')
}

async function keyboard(page) {
 await open(page)
 await checkTree(page)
 await skipToPlayback(page)
 assert(await page.locator('#play-film').evaluate(el => el.matches(':focus-visible')))
 await page.keyboard.press('Enter')
 await playingFromStart(page)
 assert.equal(await focusId(page), 'play-film')
 await page.keyboard.press('Space')
 await page.getByRole('button', { name: 'Resume film', exact: true }).waitFor()
 assert(await page.locator('#film').evaluate(video => video.paused))

 await page.locator('#film').evaluate(async video => {
  video.currentTime = 10
  await new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }))
 })
 for (const id of controls.slice(1)) {
  await page.keyboard.press('Tab')
  assert.equal(await focusId(page), id)
  if (id === 'back') {
   await page.keyboard.press('Space')
   assert(Math.abs((await position(page)) - 5) < 0.1)
   assert.equal(await status(page).textContent(), 'Went back 5 seconds.')
  }
  if (id === 'mode') {
   await page.keyboard.press('End')
   await ready(page)
   assert.match(await status(page).textContent(), /Extended description by Heart/)
  }
  if (id === 'voice') {
   await page.keyboard.press('End')
   await ready(page)
   assert.match(await status(page).textContent(), /Extended description by Michael/)
  }
  assert.equal(await focusId(page), id)
 }
 await page.keyboard.press('Tab')
 assert.equal(await focusId(page), 'film', 'Native video controls should follow the page controls')

 await page.locator('#film').evaluate(video => video.play())
 assert(await page.getByRole('button', { name: 'Pause film', exact: true }).isVisible())
 await page.locator('#film').evaluate(video => { video.currentTime = video.duration - 0.05 })
 await page.getByRole('button', { name: 'Replay film', exact: true }).waitFor()
 assert.equal(await status(page).textContent(), 'Film ended.')
 await page.locator('#play-film').press('Enter')
 await playingFromStart(page)
 assert.equal(await focusId(page), 'play-film')
}

async function touch(page) {
 await open(page)
 await checkTree(page)
 assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth))
 const boxes = await Promise.all(controls.map(id => page.locator('#' + id).boundingBox()))
 for (const [index, box] of boxes.entries()) {
  assert(box && box.width >= 44 && box.height >= 44, `Small touch target for ${controls[index]}`)
  assert(box.x >= 0 && box.x + box.width <= 320, `Clipped touch target for ${controls[index]}`)
  if (index) {
   const prior = boxes[index - 1]
   assert(box.y > prior.y + 3 || Math.abs(box.y - prior.y) <= 3 && box.x > prior.x,
    `Visual and keyboard order differ at ${controls[index]}`)
  }
 }
 await page.getByRole('button', { name: 'Play from beginning', exact: true }).tap()
 await playingFromStart(page)
 const description = page.getByRole('switch', { name: 'Audio description' })
 await description.tap()
 await ready(page)
 assert.equal(await description.getAttribute('aria-checked'), 'false')
 assert.equal(await status(page).textContent(), 'Original soundtrack only.')
 assert.equal(await page.locator('#help').textContent(), 'Turn on audio description to choose a voice and mode.')
 assert(await page.getByRole('button', { name: 'Pause film', exact: true }).isVisible())
 assert(await page.getByRole('combobox', { name: 'Voice' }).isDisabled())
 await description.tap()
 await ready(page)
 assert.equal(await description.getAttribute('aria-checked'), 'true')
 assert.equal(await status(page).textContent(), 'Adaptive description by Heart.')
 assert.match(await page.locator('#help').textContent(), /^Pauses for key actions/)
 await page.getByRole('button', { name: 'Pause film', exact: true }).tap()
 assert(await page.locator('#film').evaluate(video => video.paused))
}

async function recover(page) {
 let unavailable = true
 await page.route('**/sample/modes/*.mp4', route => unavailable ? route.abort() : route.continue())
 await page.goto(url.href, { waitUntil: 'domcontentloaded' })
 await page.getByRole('button', { name: 'Retry playback', exact: true }).waitFor()
 assert.match(await status(page).textContent(), /Playback failed.*Retry playback/)
 await skipToPlayback(page)
 unavailable = false
 await page.keyboard.press('Enter')
 await ready(page)
 assert.equal(await focusId(page), 'play-film')
 assert.match(await status(page).textContent(), /Film ready/)
 assert(await page.getByRole('button', { name: 'Play from beginning', exact: true }).isVisible())
 await page.keyboard.press('Enter')
 await playingFromStart(page)
}

async function fromHome(page) {
 // Emulate the CSS used by Windows contrast themes. Stay on keyboard input
 // all the way from the home page, with no scripted focus or media calls.
 await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
 await page.goto(new URL('/', url).href)
 const key = value => page.keyboard.press(value)
 await key('Tab')
 assert(await page.getByRole('link', { name: 'Skip to the described scene' }).evaluate(el => el === document.activeElement))
 await Promise.all([page.waitForURL(url.href), key('Enter')])
 await ready(page)
 await skipToPlayback(page)
 assert(await page.locator('#play-film').evaluate(el => {
  const style = getComputedStyle(el)
  return el.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2
 }))
 await key('Enter')
 await playingFromStart(page)
 await key('Tab')
 assert.equal(await focusId(page), 'back')
 await key('Tab')
 assert.equal(await focusId(page), 'audio')
 for (const checked of ['false', 'true']) {
  await key('Space')
  await ready(page)
  assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), checked)
  assert.equal(await focusId(page), 'audio')
 }
}

async function mixes(page) {
 await open(page)
 const activate = () => page.viewportSize().width===320?page.locator('#play-film').tap():page.locator('#play-film').press('Enter')
 for(const mode of ['standard','adaptive','extended']){
  await page.selectOption('#mode',mode)
  await ready(page)
  for(const voice of ['heart','michael']){
   await page.selectOption('#voice',voice)
   await ready(page)
   const expected='/sample/modes/'+mode+'-'+voice
   await page.waitForFunction(src=>{
    const film=document.querySelector('#film')
    return film.currentSrc.endsWith(src+'.mp4')&&film.readyState>=2&&!film.seeking&&!film.error
   },expected)
   const start=await position(page)
   await activate()
   await page.waitForFunction(at=>document.querySelector('#film').currentTime>at+.1,start)
   await activate()
   for(const ext of ['mp4','m4a','vtt']){
    const href=await page.locator('a[data-type="'+ext+'"]').getAttribute('href')
    assert.equal(new URL(href,url).pathname,expected+'.'+ext)
    const r=await page.request.get(new URL(href,url).href,{headers:{Range:'bytes=0-15'}})
    assert.equal(r.status(),206)
    assert.equal((await r.body()).length,16)
   }
  }
 }
}
async function run() {
 const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
 try {
  for (const [label, mobile, check] of [
   ['Desktop keyboard and accessibility tree', false, keyboard],
   ['Keyboard from home with forced colors', false, fromHome],
   ['320px touch and accessibility tree', true, touch],
   ['Playback error and keyboard recovery', false, recover],
   ['Six private mixes and paired downloads at desktop size',false,mixes],
   ['Six private mixes and paired downloads at 320px',true,mixes]
  ]) {
   const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 820 },
    hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce', serviceWorkers: 'block'
   })
   try {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => {
     const request = route.request()
     if (new URL(request.url()).origin === url.origin && request.method() === 'GET') return route.continue()
     errors.push(`Unexpected ${request.method()} ${request.url()}`)
     return route.abort()
    })
    await check(page)
    assert.deepEqual(errors, [])
    console.log(label + ' passed')
   } finally {
    await page.close()
   }
  }
 } finally {
  await browser.close()
 }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
