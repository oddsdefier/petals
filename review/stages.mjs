import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import { encode } from '../src/url.ts'
const dir = 'review/' + process.argv[2]
await mkdir(dir, { recursive: true })
const server = await preview({
  build: { outDir: process.argv[3] || 'dist' },
  preview: { host: '127.0.0.1', port: 4186 },
})
const browser = await chromium.launch({ args })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.on('pageerror', (e) => console.error(e))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  await page.addInitScript(() => {
    const n = Number(location.search.slice(1)) || 0
    const gone = [2, 6, 11, 0, 7, 9, 4, 10, 1, 5, 8, 12, 3].slice(0, n)
    localStorage.setItem(
      'petals:stages',
      JSON.stringify({
        count: 13,
        seed: 38,
        prize: 0,
        gone,
        history: gone.map((_, i) => (i % 2 ? 'loves me' : 'loves me not')),
        finished: n === 13,
      }),
    )
    let id = 0
    const jobs = new Map()
    window.requestAnimationFrame = (f) => {
      jobs.set(++id, f)
      return id
    }
    window.cancelAnimationFrame = (i) => jobs.delete(i)
    window.draw = () => {
      const tasks = [...jobs.values()]
      jobs.clear()
      tasks.forEach((f) => f(100))
    }
  })
  for (const [name, n] of [
    ['start', 0],
    ['mid-game', 6],
    ['three', 10],
    ['last-petal', 12],
    ['prize', 13],
  ]) {
    await page.goto(
      server.resolvedUrls.local[0] +
        '?' +
        n +
        encode({ v: 1, id: 'stages', prizes: [{ t: 'Dinner date' }] }),
    )
    await page.waitForSelector(n === 13 ? '.reveal button:enabled' : '.stage canvas', {
      state: 'attached',
    })
    await page.waitForTimeout(200)
    await page.evaluate(async () => {
      await document.fonts.ready
      window.draw()
    })
    await page.screenshot({ path: dir + '/' + name + '.png' })
    console.log(name)
  }
} finally {
  await browser.close()
  await server.close()
}
