import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import { createLink, encode } from '../src/url.ts'
import { args } from './gpu.mjs'

const server = process.env.SITE
  ? null
  : await preview({
      build: { outDir: process.argv[2] || 'dist' },
      preview: { host: '127.0.0.1', port: 4190 },
    })
const base = process.env.SITE || server.resolvedUrls.local[0]
const browser = await chromium.launch({ args })
const errors = []
const prizes = [{ t: 'Dinner date' }, { t: 'Movie night', w: 3 }]
await mkdir('review/choice', { recursive: true })
try {
  for (const kind of ['keyboard', 'fallback']) {
    const reduced = kind !== 'keyboard'
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
    if (kind === 'fallback')
      await context.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null
      })
    const page = await context.newPage()
    const link = createLink(prizes)
    const url = base + encode(link)
    const key = 'petals:' + link.id
    const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key)
    const stage = page.locator('.stage')
    const waitTurn = async (n) =>
      page.waitForFunction(
        ({ key, n }) => JSON.parse(localStorage.getItem(key)).gone.length === n,
        { key, n },
        { timeout: 3000 },
      )
    const snap = (name) => page.screenshot({ path: 'review/choice/' + kind + '-' + name + '.png' })
    await page.goto(url)
    await page.waitForSelector('.hint')
    const first = await read()
    assert.equal(first.mode, 'sweep')
    const prize = prizes[first.prize].t
    assert.equal(
      await page.textContent('.hint'),
      kind === 'fallback' ? 'tap any petal' : 'swipe around the flower',
    )
    if (kind === 'fallback') {
      const sibling = await context.newPage()
      await sibling.goto(url)
      await sibling.waitForSelector('.hint')
      for (let i = 1; i <= first.count - 2; i++) {
        await page.waitForSelector('.stage path[stroke-width="2"]')
        const point = await page.evaluate(() => {
          for (let y = 205; y < 490; y += 4)
            for (let x = 40; x < 355; x += 4) {
              if (
                document.elementFromPoint(x, y)?.matches('.stage path[stroke-width="2"]') &&
                document.elementFromPoint(x + 4, y + 4)?.matches('path[stroke-width="2"]')
              )
                return [x + 2, y + 2]
            }
        })
        assert.ok(point)
        await page.touchscreen.tap(...point)
        await waitTurn(i)
        await page.waitForTimeout(220)
        assert.match((await read()).history.at(-1), /^loves me( not)?$/)
        if (i === 2) await snap('two')
      }
      await sibling.waitForSelector('.choice')
      assert.equal(await sibling.locator('.choice button').first().textContent(), prize)
      await snap('pair')
      await page.touchscreen.tap(119, 426)
      await sibling.waitForSelector('.reveal')
      assert.equal(await sibling.textContent('.reveal h1'), prize)
    } else {
      await page.keyboard.press('Tab')
      for (let n = 1; n <= first.count - 2; n++) {
        await page.keyboard.press('ArrowRight')
        assert.match(await stage.getAttribute('aria-label'), /petal.*enter/)
        if (n === 2) await snap('selected')
        await page.keyboard.press('Enter')
        await waitTurn(n)
      }
      await page.waitForSelector('.choice')
      await page.keyboard.press('Enter')
      assert.equal((await read()).finished, false)
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowLeft')
      assert.equal(await page.evaluate(() => document.activeElement.textContent), prize)
      await page.keyboard.press('Enter')
      await waitTurn(first.count - 1)
      assert.equal(await page.locator('.reveal').count(), 0)
    }
    const won = await read()
    assert.equal(won.finished, true)
    assert.equal(won.prize, first.prize)
    if (kind !== 'keyboard') await page.waitForSelector('.reveal')
    await page.reload()
    await page.waitForSelector('.instant h1')
    assert.equal(await page.textContent('h1'), prize)
    assert.deepEqual(await read(), won)
    await page.waitForTimeout(350)
    await snap('prize')
    console.log(kind, 'verified', won.count, won.history)
    await context.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
