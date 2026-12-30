import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { encode } from '../src/url.ts'

const server = await preview({
  build: { outDir: process.argv[2] || 'dist' },
  preview: { host: '127.0.0.1', port: 4197 },
})
const browser = await chromium.launch()
const prize = 'موعد عشاء 🌙 with you ' + '花'.repeat(38)
const url = server.resolvedUrls.local[0] + encode({ v: 1, id: 'words', prizes: [{ t: prize }] })
try {
  for (const reduced of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : get.call(this, type, ...args)
      }
    })
    await page.goto(url)
    await page.waitForSelector('.hint')
    const delays = (selector) =>
      page
        .locator(selector + ' span')
        .evaluateAll((words) => words.map((w) => parseFloat(getComputedStyle(w).animationDelay) * 1000))
    assert.deepEqual(await delays('.hint'), reduced ? [0, 0, 0] : [180, 248, 316])
    const stage = page.locator('.stage')
    const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('petals:words')))
    const count = (await state()).count
    for (let i = 1; i <= count; i++) {
      await stage.press('Enter')
      await page.waitForFunction(
        (i) => JSON.parse(localStorage.getItem('petals:words')).gone.length === i,
        i,
      )
      if ((await state()).finished) {
        assert.equal((await page.textContent('main')).includes('loves me'), false)
        break
      }
      const latest = (await state()).history.at(-1)
      assert.equal(await page.textContent('.phrase'), latest)
      assert.equal(await page.locator('.phrase').evaluate((p) => p.getAnimations().length), 1)
      if (i === 2)
        assert.deepEqual(
          await delays('.phrase'),
          latest.split(' ').map((_, j) => (reduced ? 0 : 42 * j)),
        )
    }
    await page.waitForSelector('.reveal h1')
    const words = await delays('h1')
    if (reduced) assert.ok(words.every((t) => t === 0))
    else {
      assert.ok(words[0] === 85 && words.at(-1) <= 280)
      assert.ok(words.every((t, i) => i === 0 || t > words[i - 1]))
    }
    assert.equal(await page.textContent('h1'), prize)
    assert.ok(await page.locator('h1').evaluate((h) => h.scrollWidth <= h.clientWidth))
    await page.waitForSelector('.reveal button:enabled')
    await page.reload()
    await page.waitForSelector('.instant h1')
    assert.equal(await page.textContent('h1'), prize)
    assert.equal(
      await page.locator('.instant>div').evaluate((el) => el.getAnimations({ subtree: true }).length),
      0,
    )
    await page.close()
    console.log(
      reduced ? 'Reduced motion' : 'Stagger',
      'passed for rapid plucks, multilingual prize and reload',
    )
  }
} finally {
  await browser.close()
  await server.close()
}
