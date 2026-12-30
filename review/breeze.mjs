import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { encode } from '../src/url.ts'
import assert from 'node:assert/strict'
const server = await preview({
  build: { outDir: process.argv[2] || 'dist' },
  preview: { host: '127.0.0.1', port: 4196 },
})
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ args })
const errors = []
const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('petals:wind')))
async function game(reduce = false) {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((reduced) => {
    window.sounds = []
    window.pulses = []
    if (reduced) window.AudioContext = undefined
    else
      window.AudioContext = class extends AudioContext {
        constructor() {
          super()
          window.sounds.push(this)
        }
      }
    Object.defineProperty(navigator, 'vibrate', {
      value: (ms) => {
        window.pulses.push(ms)
        return true
      },
    })
  }, reduce)
  await page.goto(base + encode({ v: 1, id: 'wind', prizes: [{ t: 'A sunny day' }] }))
  await page.waitForSelector('canvas')
  return page
}
try {
  const idle = await game()
  const touched = await game()
  const reduced = await game(true)
  await touched.touchscreen.tap(80, 180)
  await touched.waitForFunction(() => window.sounds[0]?.state === 'running')
  await touched.waitForFunction(() => JSON.parse(localStorage.getItem('petals:wind')).breezeDone)
  for (const hidden of [true, false]) {
    await touched.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
    await touched.waitForFunction(
      (expected) => window.sounds[0].state === expected,
      hidden ? 'suspended' : 'running',
    )
  }
  await touched.locator('.mute').tap()
  await touched.waitForFunction(() => window.sounds[0]?.state === 'closed')
  await touched.reload()
  await touched.getByLabel('unmute sound').waitFor()
  await idle.waitForFunction(() => JSON.parse(localStorage.getItem('petals:wind')).gone.length === 1, null, {
    timeout: 9500,
  })
  assert.equal(await idle.evaluate(() => window.sounds.length), 0)
  assert.deepEqual(await idle.evaluate(() => window.pulses), [10])
  const before = await state(idle)
  assert.match(before.history[0], /^loves me( not)?$/)
  await idle.waitForSelector('.hint')
  assert.equal(await idle.textContent('.hint'), 'tap three petals')
  await idle.reload()
  await idle.waitForSelector('canvas')
  await idle.waitForTimeout(6800)
  assert.deepEqual(await state(idle), before)
  assert.equal((await state(touched)).gone.length, 0)
  assert.equal((await state(reduced)).gone.length, 0)
  for (const page of [touched, reduced]) {
    await page.locator('.stage').press('Enter')
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('petals:wind')).gone.length === 1)
    assert.equal(await page.evaluate(() => window.sounds.length), 0)
    assert.deepEqual(await page.evaluate(() => window.pulses), page === reduced ? [] : [10])
  }
  assert.deepEqual(errors, [])
  console.log(
    'Single idle breeze, saved cancellation, gesture-gated audio, suspend/resume, muted reload, unavailable audio and vibration requests passed',
  )
} finally {
  await browser.close()
  await server.close()
}
