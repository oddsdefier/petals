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
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  await page.goto(base)
  await page.waitForSelector('canvas')
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    await page.screenshot({ path: 'review/final/creator-' + width + '.png' })
  }
  await page.evaluate(() => {
    const gone = Array.from({ length: 16 }, (_, i) => i)
    localStorage.setItem(
      'petals:long',
      JSON.stringify({
        seed: 3,
        count: 16,
        prize: 0,
        gone,
        history: gone.map((_, i) => (i % 2 ? 'loves me' : 'loves me not')),
        finished: true,
      }),
    )
  })
  const t = '🌸'.repeat(80)
  await page.goto(base + encode({ v: 1, id: 'long', prizes: [{ t }] }))
  await page.waitForSelector('.reveal.instant')
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(250)
    assert.equal(await page.locator('h1').textContent(), t)
    assert.ok(
      await page
        .locator('h1')
        .evaluate(
          (h) =>
            h.scrollWidth <= h.clientWidth &&
            h.parentElement.offsetHeight <= h.closest('section').clientHeight,
        ),
    )
    await page.screenshot({ path: 'review/final/long-' + width + '.png' })
  }
} finally {
  await browser.close()
  await server.close()
}
