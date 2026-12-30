import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { encode } from '../src/url.ts'
import assert from 'node:assert/strict'

const server = await preview({
  build: { outDir: process.env.OUT_DIR || process.argv[2] || 'dist' },
  preview: { host: '127.0.0.1', port: 4199 },
})
const url = server.resolvedUrls.local[0] + encode({ v: 1, id: 'fingers', prizes: [{ t: 'Dinner date' }] })
const browser = await chromium.launch({ args })
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const cdp = await page.context().newCDPSession(page)
  await page.goto(url)
  await page.waitForSelector('canvas')
  const get = () => page.evaluate(() => JSON.parse(localStorage.getItem('petals:fingers')))
  async function targets() {
    return page.evaluate(() => {
      const host = document.querySelector('.stage')
      const found = []
      for (let i = 0; i < 32; i++) {
        const a = (Math.PI * 2 * i) / 32
        const x = Math.round(195 + 91 * Math.cos(a)),
          y = Math.round(351 + 91 * Math.sin(a))
        host.dispatchEvent(
          new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y }),
        )
        if (host.style.cursor === 'grab') found.push({ x, y })
      }
      return found
    })
  }
  const points = await targets()
  assert.ok(points.length >= 4)
  async function fingers(p, q) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { ...p, id: 1 },
        { ...q, id: 2 },
      ],
    })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { ...p, y: p.y - 100, id: 1 },
        { ...q, y: q.y - 100, id: 2 },
      ],
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await fingers(points[0], { x: points[0].x + 1, y: points[0].y })
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('petals:fingers')).gone.length === 1,
    undefined,
    { timeout: 5000 },
  )
  const next = await targets()
  await fingers(next[0], next[Math.floor(next.length / 2)])
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('petals:fingers')).gone.length === 3,
    undefined,
    { timeout: 5000 },
  )
  const state = await get()
  assert.equal(new Set(state.gone).size, 3)
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => document.querySelector('canvas').width === 844)
  await page.screenshot({ path: 'review/rotated.png' })
  assert.deepEqual(await get(), state)
  assert.deepEqual(errors, [])
  console.log('same-petal multitouch, different petals and rotation passed')
} finally {
  await browser.close()
  await server.close()
}
