import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { encode } from '../src/url.ts'
import { resolve } from 'node:path'

const dist = process.argv[2] || 'dist'
for (const name of ['petals', 'three', 'nunito']) {
  const notice = 'licenses/' + name + '.txt'
  const source = name === 'petals' ? 'LICENSE' : 'public/' + notice
  assert.equal(await readFile(resolve(dist, notice), 'utf8'), await readFile(source, 'utf8'))
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const origin = 'https://static.example/games/petals/'
  const requests = []
  await page.route('**/*', (route) => {
    const path = route.request().url()
    requests.push(path)
    if (!path.startsWith(origin)) return route.abort()
    const asset = path.slice(origin.length).split('#')[0] || 'index.html'
    return route.fulfill({ path: resolve(dist, asset) })
  })
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    HTMLCanvasElement.prototype.getContext = () => null
  })
  const prize = '<b>おめでとう</b>'
  const game = origin + encode({ v: 1, id: 'nested', prizes: [{ t: prize }] })
  await page.goto(game)
  await page.waitForSelector('.phrase')
  await page.locator('.stage').press('Space')
  await page.waitForFunction(() => document.querySelector('.phrase').textContent.startsWith('loves'))
  await page.goto(origin + '#broken')
  await page.waitForSelector('.broken')
  await page.goto(game)
  await page.waitForSelector('.stage')
  assert.equal(await page.textContent('.phrase'), '')
  for (let i = 0; i < 15; i++) {
    if (await page.locator('.reveal').count()) break
    await page.keyboard.press('Tab')
    await page.locator('.stage').press('Enter')
    await page.waitForTimeout(160)
  }
  await page.waitForSelector('.reveal')
  assert.equal(await page.textContent('h1'), prize)
  assert.equal(await page.locator('h1 b').count(), 0)
  assert.ok(requests.every((r) => r.startsWith(origin)))
  console.log(
    'Nested static deployment, local-only assets, full storage and literal prize markup passed.',
  )
} finally {
  await browser.close()
}
