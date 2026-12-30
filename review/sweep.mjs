import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from 'vite'
import { args } from './gpu.mjs'
import { encode } from '../src/url.ts'

await mkdir('review/rose', { recursive: true })
const serve = process.env.SITE
  ? null
  : await preview({
      build: { outDir: process.argv[2] || 'dist' },
      preview: { host: '127.0.0.1', port: 4192 },
    })
const base = process.env.SITE || serve.resolvedUrls.local[0]
const wk = process.argv[3] === 'webkit'
const browser = wk
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE })
  : await chromium.launch({ args })
const errors = []
const url = base + encode({ v: 1, id: 'pink', prizes: [{ t: 'Dinner date' }] })
const read = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('petals:pink')))
async function play(width, height, seed, count) {
  const phone = width < 500
  const mode = wk ? 'webkit' : phone ? 'touch' : 'mouse'
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: phone })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(
    ({ seed, count }) => {
      if (!localStorage.getItem('petals:pink'))
        localStorage.setItem(
          'petals:pink',
          JSON.stringify({
            seed,
            count,
            prize: 0,
            mode: 'catch',
            gone: [],
            history: [],
            finished: false,
            breezeDone: true,
          }),
        )
      const callbacks = new Map()
      let id = 0,
        clock = 1
      window.requestAnimationFrame = (f) => {
        callbacks.set(++id, f)
        return id
      }
      window.cancelAnimationFrame = (id) => callbacks.delete(id)
      window.step = (n) => {
        for (let i = 0; i < n; i++) {
          const run = [...callbacks.values()]
          callbacks.clear()
          clock += 80
          run.forEach((f) => f(clock))
        }
      }
    },
    { seed, count },
  )
  const step = (n) => page.evaluate((n) => window.step(n), n)
  const init = async () => {
    await page.waitForSelector('canvas', { state: 'attached', timeout: 8000 })
    await page.evaluate(() => document.fonts.ready)
    await step(6)
  }
  const snap = async (name) => page.screenshot({ path: 'review/rose/' + mode + '-' + name + '.png' })
  await page.goto(url)
  await init()
  const cdp = phone && !wk ? await page.context().newCDPSession(page) : null
  async function send(type, x, y) {
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
      })
    } else if (type === 'touchEnd') await page.mouse.up()
    else {
      await page.mouse.move(x, y)
      if (type === 'touchStart') await page.mouse.down()
    }
  }
  const pixels = await snap('start')
  const raw = execFileSync('magick', ['png:-', '-depth', '8', 'rgb:-'], {
    input: pixels,
    maxBuffer: width * height * 4,
  })
  let pink = 0
  for (let i = 0; i < raw.length; i += 3)
    if (raw[i] > raw[i + 1] + 38 && raw[i + 2] > raw[i + 1] - 6 && raw[i] > 145) pink++
  assert.ok(pink > Math.min(width, height) ** 2 * 0.14, 'pink across the bloom')
  assert.equal(await page.textContent('.hint'), 'swipe around the flower')
  const radius = Math.min(width * 0.235, height * 0.19)
  for (let j = 0; j <= 36; j++) {
    const a = ((phone ? 1 : -1) * j * Math.PI) / 18
    await send(
      j ? 'touchMove' : 'touchStart',
      Math.round(width / 2 + radius * Math.cos(a)),
      Math.round(height * 0.416 + radius * Math.sin(a)),
    )
    await step(1)
    if (j === 18) {
      const game = await read(page)
      console.log(mode, 'halfway', game.gone)
      assert.ok(game.gone.length >= 3 && game.gone.length < count - 1)
      await snap('sweep')
      if (phone) {
        await send('touchEnd')
        // Resume just inside the cleared semicircle.
        await send('touchStart', width / 2, radius + height * 0.416)
        for (let k = 10; k <= 18; k++) {
          const b = (k * Math.PI) / 18
          await send('touchMove', width / 2 + radius * Math.cos(b), height * 0.416 + radius * Math.sin(b))
        }
      }
    }
  }
  await send('touchEnd')
  await step(25)
  const last = await read(page)
  console.log(mode, 'swept', last.gone)
  assert.equal(last.gone.length, count - 1)
  assert.equal(last.finished, false)
  assert.equal(last.bud.length, 3)
  await page.reload()
  await init()
  assert.deepEqual(await read(page), last)
  assert.equal(await page.textContent('.hint'), 'pull the last petal')
  await snap('last')
  const point = await page.evaluate(() => {
    const host = document.querySelector('.stage')
    for (let r of [0.21, 0.15, 0.27, 0.1])
      for (let j = 0; j < 48; j++) {
        const a = (Math.PI * j) / 24
        const x = innerWidth / 2 + Math.min(innerWidth, innerHeight) * r * Math.cos(a)
        const y = innerHeight * 0.416 + Math.min(innerWidth, innerHeight) * r * Math.sin(a)
        host.dispatchEvent(
          new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y }),
        )
        if (host.style.cursor === 'grab') return [x, y]
      }
  })
  assert.ok(point)
  await send('touchStart', ...point)
  await send('touchMove', point[0], point[1] + 45)
  await step(1)
  assert.equal((await read(page)).finished, false)
  await send('touchMove', point[0], point[1] + 108)
  await send('touchEnd')
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('petals:pink')).finished, null, {
    polling: 10,
    timeout: 3000,
  })
  await step(42)
  await page.waitForSelector('h1', { state: 'attached', timeout: 3000 })
  await page.waitForTimeout(650)
  await snap('prize')
  assert.equal(await page.textContent('h1'), 'Dinner date')
  await page.reload()
  await init()
  assert.equal(await page.textContent('.instant h1'), 'Dinner date')
  if (phone) {
    await page.goto(base)
    await init()
    await snap('creator')
  }
  await page.close()
}
try {
  await play(390, 844, 38, 13)
  if (!wk) await play(1440, 900, 91, 14)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await serve?.close()
}
