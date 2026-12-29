// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
const axe = readFileSync(new URL(import.meta.resolve('axe-core/axe.min.js')),"utf8")
const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})

/** @param {import('playwright').Page} page */
async function accessibility(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false)
  await page.addScriptTag({content:axe})
  const violations = await page.evaluate(async () => {
    const scanner = /** @type {{axe:typeof import('axe-core')}} */ (
      /** @type {unknown} */ (window))
    const audit = await scanner.axe.run()
    return audit.violations.map(item => [item.id,item.nodes.map(node => node.target)])
  })
  assert.deepEqual(violations,[])
}

try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage({viewport:mobile ? {width:320,height:640} : {width:1200,height:900},hasTouch:mobile})
    page.setDefaultTimeout(6500)
    /** @type {string[]} */
    const issues = []
    const origin = 'http://127.0.0.1'
    await page.route('**/*',async route => {
      const {pathname,origin:requested} = new URL(route.request().url())
      const html = /^\/\.local\/pilot\/(?:listener|review)\.html$/u.test(pathname)
      const movie = /^\/data\/sample\/modes\/(?:adaptive|standard|extended)-(?:heart|michael)\.mp4$/u.test(pathname)
      if (requested !== origin || (!movie && !html) || route.request().method() !== 'GET') {
        issues.push('Unexpected network')
        await route.abort()
      } else await route.fulfill({path:pathname.slice(1)})
    })
    page.on('pageerror',error => issues.push(error.message))
    /** @param {string} id */
    const activate = async id => {
      const control = page.locator('#' + id)
      if (mobile) return control.tap()
      for (let i=0;i<14 && !await control.evaluate(el=>el===document.activeElement);i++) {
        await page.keyboard.press('Tab')
      }
      assert.ok(await control.evaluate(el=>el===document.activeElement),id + ' unreachable by keyboard')
      await page.keyboard.press('Enter')
    }
    const nearEnd = async () => {
      await page.waitForFunction(() => {
        const audio = document.querySelector('audio')
        return audio && !audio.paused && audio.currentTime>0 && isFinite(audio.duration)
      })
      await page.evaluate(() => {
        const audio = document.querySelector('audio')
        if (audio) audio.currentTime = audio.duration - .2
      })
    }
    for (const number of [1,2,3,4]) {
      await page.goto(origin + '/.local/pilot/listener.html?order=' + number)
      if (number === 1) await accessibility(page)
      if (mobile) await page.selectOption('#order',String(number))
      else {
        await page.keyboard.press('Tab')
        await page.keyboard.press(String(number))
      }
      await activate('agree')
      for (const round of [0,1]) {
        assert.equal(await page.locator('#question').isVisible(),false)
        await activate('play')
        await nearEnd()
        await page.locator('#question').waitFor()
        assert.ok(await page.locator('#question').evaluate(el=>el===document.activeElement))
        assert.equal(await page.locator('#ask').isVisible(),number<=2 ? round===0 : round!==0)
        const ask = await page.locator('#ask').isVisible()
        if (ask) {
          await activate('ask')
          const expected = (await page.textContent('#question'))?.includes('key')?'red flower pot':'green mailbox'
          assert.ok((await page.textContent('#answer'))?.includes(expected))
        }
        if (number === 1 && round === 0) await accessibility(page)
        await activate('back')
        assert.equal(await page.textContent('#answer'),'')
        await nearEnd()
        await page.waitForFunction(() => document.querySelector('audio')?.ended)
        await activate('resume')
        await nearEnd()
        await page.waitForFunction(()=>document.getElementById('elapsed')?.textContent?.includes('seconds'))
        if (!round) await activate('next')
      }
      await activate('stop')
      assert.equal(await page.textContent('#elapsed'),'')
    }
    await page.goto(origin + '/.local/pilot/review.html')
    await accessibility(page)
    for (let i=0;i<6;i++) {
      await page.selectOption('select#mix',{index:i})
      assert.ok(await page.locator('fieldset').count()>=5)
      assert.equal(await page.locator('input').isDisabled(),true)
      await page.locator('fieldset button').first().click()
      await page.waitForFunction(()=> {
        const v=document.querySelector('video')
        return v && !v.paused && v.currentTime>2.2
      })
    }
    const [file] = await Promise.all([page.waitForEvent('download'),page.locator('form > button').click()])
    const receipt = JSON.parse(readFileSync(await file.path(),'utf8'))
    assert.equal(receipt.attested,false)
    assert.ok(receipt.decisions.every(/** @param {{status:string}} d */ d=>d.status==='pending'))
    assert.deepEqual(issues,[])
    console.log((mobile ? '320px touch':'desktop keyboard') + ' passed all four orders, six private mixes, axe and offline checks.')
    await page.close()
  }
} finally {
  await browser.close()
}
