import { mkdir } from 'node:fs/promises'
import { encode } from '../src/url.ts'
import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from 'vite'
const server = await preview({
  build: { outDir: process.env.OUT_DIR || 'dist' },
  preview: { host: '127.0.0.1', port: 4194 },
})
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ args })
const errors = []
const prize = 'Dinner date'
try {
  for (const [width, height, seed, count, mode] of [
    [390, 844, 38, 13, 'touch'],
    [390, 844, 1869, 9, 'keyboard'],
    [390, 844, 850, 16, 'fast'],
    [1440, 900, 91, 14, 'mouse'],
  ]) {
    const mobile = width === 390
    if (process.argv[3] && process.argv[3] !== mode) continue
    const dir = 'review/' + (process.argv[2] || 'final') + '/' + mode
    await mkdir(dir, { recursive: true })
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile })
    page.setDefaultTimeout(60000)
    page.on('pageerror', (e) => {
      console.log(e)
      errors.push(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') {
        errors.push(m.text())
        console.log(m.text())
      }
    })
    // Step rAF deterministically so software WebGL can capture the exact transition frames.
    await page.addInitScript(
      ({ seed, count }) => {
        if (!localStorage.getItem('petals:play'))
          localStorage.setItem(
            'petals:play',
            JSON.stringify({ seed, count, prize: 1, gone: [], history: [], finished: false }),
          )
        const callbacks = new Map()
        let i = 0,
          time = 1
        window.requestAnimationFrame = (f) => {
          callbacks.set(++i, f)
          return i
        }
        window.cancelAnimationFrame = (id) => callbacks.delete(id)
        window.step = (n = 1) => {
          for (let j = 0; j < n; j++) {
            const next = [...callbacks.values()]
            callbacks.clear()
            time += 100
            next.forEach((f) => f(time))
          }
        }
      },
      { seed, count },
    )
    const step = (n = 1) => page.evaluate((n) => window.step(n), n)
    const snap = async (name) => {
      await page.screenshot({ path: dir + '/' + name + '.png', timeout: 90000 })
      console.log(name, width)
    }
    const url = base + encode({ v: 1, id: 'play', prizes: [{ t: 'Won’t be drawn' }, { t: prize }] })
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('petals:play')))
    const init = async () => {
      await page.waitForSelector('canvas', { state: 'attached' })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(150)
      await step(2)
    }
    await page.goto(url)
    await init()
    assert.equal(await page.textContent('.phrase'), 'swipe around the flower')
    assert.equal((await read()).mode, 'sweep')
    await snap('start')
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, x, y) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
      })
    async function pull([x, y], amount) {
      const a = Math.atan2(height * 0.416 - y, width / 2 - x)
      const to = (d) => [x + Math.cos(a) * d, y + Math.sin(a) * d]
      if (mobile) {
        await touch('touchStart', x, y)
        if (amount) {
          await touch('touchMove', ...to(Math.min(32, amount)))
          await step()
          if (amount > 32) await touch('touchMove', ...to(amount))
        }
        await touch('touchEnd')
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(...to(amount), { steps: 3 })
        await page.mouse.up()
      }
    }
    const locate = () =>
      page.evaluate(() => {
        const host = document.querySelector('.stage')
        const d = Math.min(innerWidth * 0.35, innerHeight * 0.31)
        for (const rad of [0.75, 0.55, 0.42, 0.32, 0.24, 0.9])
          for (let i = 0; i < 42; i++) {
            const a = (2 * Math.PI * i) / 42
            const x = Math.round(innerWidth * 0.5 + d * rad * Math.cos(a)),
              y = Math.round(innerHeight * 0.416 + d * rad * Math.sin(a))
            host.dispatchEvent(
              new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y }),
            )
            if (host.style.cursor === 'grab') return [x, y]
          }
      })

    if (mode === 'keyboard') {
      await page.keyboard.press('Tab')
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.evaluate(() => document.activeElement.className), 'stage')
    }
    if (mode === 'touch') {
      await pull(await locate(), 0)
      await step(3)
      assert.equal((await read()).gone.length, 0)
      await pull(await locate(), 32)
      await step(6)
      assert.equal((await read()).gone.length, 0)
      await page.locator('.mute').click({ force: true })
      assert.equal(await page.evaluate(() => localStorage.getItem('petals-muted')), '1')
    }
    for (let i = 0; i < count; i++) {
      if (mode === 'keyboard') await page.keyboard.press('Enter')
      else {
        const point = await locate()
        assert.ok(point, 'missing target at ' + i)
        if (i === count - 1 && mode === 'touch') {
          await pull(point, 75)
          await step(5)
          assert.equal((await read()).gone.length, i)
        }
        await pull(await locate(), 110)
      }
      await page.waitForFunction(
        (i) => JSON.parse(localStorage.getItem('petals:play')).gone.length === i + 1,
        i,
        { polling: 10, timeout: 3000 },
      )
      const s = await read()
      assert.equal(s.prize, 1)
      await step(mode === 'fast' ? 1 : 4)
      if (i === 0) await snap('phrase')
      if (s.finished) {
        assert.equal(i, count - 1)
        assert.equal(await page.textContent('.phrase'), '')
        await step(11)
        await snap('rising')
        if (mode === 'fast') {
          await page.reload()
          await init()
        } else await step(26)
        await page.waitForSelector('.reveal', { state: 'attached' })
        await page.waitForTimeout(700)
        await snap('prize')
        assert.equal(await page.textContent('h1'), prize)
        await page.reload()
        await init()
        assert.equal(await page.textContent('.reveal.instant h1'), prize)
        assert.deepEqual(await read(), s)
        break
      } else if ([Math.floor(count / 2), count - 3, count - 1].includes(i + 1)) {
        await step(23)
        await page.waitForTimeout(1250)
        await snap(i + 1 === count - 1 ? 'last-petal' : i + 1 === count - 3 ? 'three' : 'mid-game')
        if (mode === 'touch' && i + 1 === Math.floor(count / 2)) {
          await page.reload()
          await init()
          assert.deepEqual(await read(), s)
          assert.equal(await page.locator('.mute').getAttribute('aria-label'), 'unmute sound')
        }
      }
    }
    assert.ok((await read()).finished)
    await page.close()
    console.log(mode, 'passed')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
