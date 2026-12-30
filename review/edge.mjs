import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { encode } from '../src/url.ts'
const server = await preview({
  build: { outDir: process.argv[2] || 'dist' },
  preview: { host: '127.0.0.1', port: 4198 },
})
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ args })
const context = await browser.newContext({
  reducedMotion: 'reduce',
  viewport: { width: 390, height: 844 },
})
const errors = []
context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
const t = '🌸'.repeat(80)
const url = base + encode({ v: 1, id: 'check', prizes: [{ t }] })
const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('petals:check')))
try {
  const a = await context.newPage()
  await a.goto(url)
  await a.waitForSelector('canvas')
  await a.evaluate(() =>
    document
      .querySelector('canvas')
      .getContext('webgl2')
      .getExtension('WEBGL_lose_context')
      .loseContext(),
  )
  await a.waitForSelector('.stage>svg')
  console.log('context loss')
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args)
    }
  })
  const b = await context.newPage()
  await b.goto(url)
  await b.waitForSelector('.stage>svg')
  await a.locator('.stage').press('Enter')
  await b.waitForFunction(() => document.querySelector('.phrase')?.textContent.startsWith('loves'))
  assert.equal((await state(b)).gone.length, 1)
  console.log('storage sync')
  await b.locator('.stage').press('Space')
  await a.waitForFunction(
    () => document.querySelectorAll('.stage path[style*="pointer-events: none"]').length >= 2,
  )
  for (let i = 2; !(await state(a)).finished; i++) {
    await a.locator('.stage').press('Enter')
    await a.waitForFunction(
      (i) => JSON.parse(localStorage.getItem('petals:check')).gone.length === i + 1,
      i,
      { timeout: 3000 },
    )
  }
  assert.ok((await state(a)).finished)
  await a.reload()
  await a.waitForSelector('.reveal')
  await b.waitForSelector('.reveal')
  assert.equal(await a.textContent('h1'), t)
  await a.getByRole('button', { name: 'copy prize' }).click()
  await a.waitForSelector('.reveal textarea')
  assert.equal(await a.evaluate(() => document.querySelector('textarea').selectionEnd), t.length)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 568],
  ]) {
    await a.setViewportSize({ width, height })
    await a.waitForTimeout(150)
    const rect = await a.locator('.reveal>div').boundingBox()
    assert.ok(rect.y >= 0 && rect.y + rect.height <= height + 1, JSON.stringify(rect))
  }
  console.log('last pluck reload, long Unicode and manual copy')
  await a.goto(base + '#broken')
  await a.waitForSelector('.broken')
  await a.goto(base)
  await a.waitForSelector('form')
  for (let i = 1; i < 10; i++) await a.getByText('add', { exact: true }).click()
  assert.equal(await a.locator('input').count(), 10)
  await a.reload()
  await a.evaluate(() => localStorage.setItem('petals:check', 'bad'))
  await a.goto(url)
  await a.waitForSelector('.phrase')
  assert.equal((await state(a)).gone.length, 0)
  console.log('hash change, 10 inputs and invalid save')
  const c = await context.newPage()
  await c.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    }),
  )
  await c.goto(url)
  await c.waitForSelector('.stage>svg')
  await c.locator('.stage').press('Space')
  await c.waitForFunction(() => document.querySelector('.phrase').textContent.startsWith('loves'))
  assert.deepEqual(errors, [])
  console.log('storage denied')
} finally {
  await browser.close()
  await server.close()
}
