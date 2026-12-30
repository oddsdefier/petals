import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { preview } from 'vite'
import { args } from './gpu.mjs'
import { createLink, encode, decode } from '../src/url.ts'
import { offers, start, pluck, picksLeft } from '../src/game.ts'
import { mkdir } from 'node:fs/promises'

const engine = process.argv[3] || 'chromium'
const server = process.env.SITE
  ? null
  : await preview({
      build: { outDir: process.argv[2] || 'dist' },
      preview: { host: '127.0.0.1', port: 4189 },
    })
const root = process.env.SITE || server.resolvedUrls.local[0]
const wk = engine === 'webkit'
const browser = wk
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE })
  : await chromium.launch({ args })
const errors = []
const dir = 'review/choice/'
await mkdir(dir, { recursive: true })
const snap = (page, name) => page.screenshot({ path: dir + engine + '-' + name + '.png' })
const data = process.env.DEMO
  ? decode(new URL(process.env.DEMO).hash)
  : createLink([{ t: 'Dinner date' }, { t: 'Movie night' }, { t: 'Breakfast in bed' }])
const url = process.env.DEMO || root + encode(data)
const key = 'petals:' + data.id
async function open({ width = 390, height = 844, reduce = false, svg = false } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  })
  context.on('page', (p) => {
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(15_000)
    p.setDefaultNavigationTimeout(30_000)
  })
  if (svg)
    await context.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null
    })
  return context.newPage()
}
const read = (page, k = key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), k)
const turn = (page, k, n) =>
  page.waitForFunction(({ k, n }) => JSON.parse(localStorage.getItem(k)).gone.length === n, { k, n })
async function setChoice(page, data, seed) {
  let s = { ...start(data.prizes, () => 0), seed }
  for (let i = 0; picksLeft(s) > 0; i++) s = pluck(s, i)
  const key = 'petals:' + data.id
  await page.addInitScript(
    ({ key, s }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(s))
    },
    { key, s },
  )
  await page.goto(root + encode(data))
  await page.waitForSelector('.choice')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(660)
}
async function layout() {
  for (const long of [false, true]) {
    const page = await open({ reduce: true })
    const game = createLink(long ? [{ t: 'お'.repeat(80) }, { t: '🌸'.repeat(80) }] : data.prizes)
    await setChoice(page, game, 38)
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [1440, 900],
      [844, 390],
      [568, 320],
      [768, 768],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(200)
      await snap(page, (long ? 'long-' : 'pair-') + width)
      const boxes = await page.locator('.choice button').evaluateAll((btns) =>
        btns.map((b) => {
          const name = b.firstElementChild.getBoundingClientRect()
          const r = b.getBoundingClientRect()
          return {
            top: name.top - r.top,
            clearance: name.top - document.querySelector('.choice h1').getBoundingClientRect().bottom,
            bottom: r.bottom - name.bottom,
            left: name.left,
            right: innerWidth - name.right,
            size: getComputedStyle(b).fontSize,
          }
        }),
      )
      console.log(width, boxes)
      assert.ok(boxes.every((b) => [b.top, b.bottom, b.left, b.right, b.clearance].every((d) => d >= -1)))
    }
    await page.context().close()
  }
}
async function creatorGame() {
  const page = await open({ reduce: true })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    })
  })
  await page.goto(root)
  const fields = page.locator('input')
  const note = page.locator('.gift-rule')
  await fields.first().fill('Dinner date')
  await page.getByRole('button', { name: 'add', exact: true }).click()
  await fields.last().fill('dinner date')
  assert.match(await note.textContent(), /matching/)
  await fields.last().fill('Movie night')
  assert.match(await note.textContent(), /choose one/)
  await page.getByRole('button', { name: 'add', exact: true }).click()
  await fields.last().fill('Breakfast in bed')
  await fields.last().blur()
  assert.match(await note.textContent(), /two gifts/)
  await page.waitForTimeout(350)
  await snap(page, 'creator')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(450)
  await snap(page, 'creator-desktop')
  await page.locator('button[type=submit]').click()
  const fresh = await page.evaluate(() => window.copied)
  const link = decode(new URL(fresh).hash)
  const k = 'petals:' + link.id
  assert.equal(link.prizes.length, 3)
  await page.goto(fresh)
  await page.waitForSelector('.hint')
  const first = await read(page, k)
  await page.locator('.stage').focus()
  for (let i = 1; i <= first.count - 2; i++) {
    await page.keyboard.press('Enter')
    await turn(page, k, i)
  }
  const labels = page.locator('.choice button')
  await labels.last().waitFor()
  await page.waitForTimeout(300)
  await snap(page, 'desktop-offers')
  const name = await labels.last().textContent()
  await labels.last().click()
  await page.waitForSelector('.reveal')
  assert.equal(await page.textContent('.reveal h1'), name)
  assert.equal(link.prizes[(await read(page, k)).prize].t, name)
  await snap(page, 'desktop-winner')
  await page.context().close()
  console.log('creator, duplicate gift explanation, new link, desktop choice by name passed')
}
async function swipe() {
  const page = await open()
  await page.goto(url)
  await page.waitForSelector('canvas')
  await page.waitForTimeout(2700)
  const first = await read(page)
  const cdp = wk ? null : await page.context().newCDPSession(page)
  async function send(type, x, y) {
    if (cdp)
      return cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }],
      })
    if (type === 'touchEnd') return page.mouse.up()
    await page.mouse.move(x, y)
    if (type === 'touchStart') await page.mouse.down()
  }
  await snap(page, 'start')
  for (let i = 0; i <= 40; i++) {
    const a = (-i * Math.PI) / 18
    await send(
      i ? 'touchMove' : 'touchStart',
      Math.round(195 + 98 * Math.cos(a)),
      Math.round(350 + 94 * Math.sin(a)),
    )
  }
  await send('touchEnd')
  await page.waitForSelector('.choice')
  await page.waitForTimeout(1550)
  const state = await read(page)
  console.log('sweep', state)
  assert.equal(state.gone.length, first.count - 2)
  const options = offers(state, data.prizes)
  const names = options.map((o) => data.prizes[o.prize].t)
  assert.deepEqual(await page.locator('.choice button').allTextContents(), names)
  await snap(page, 'choice')
  await page.reload()
  await page.waitForSelector('.choice')
  await page.waitForTimeout(750)
  assert.deepEqual(await read(page), state)
  assert.deepEqual(await page.locator('.choice button').allTextContents(), names)
  await send('touchStart', 268, 424)
  await send('touchMove', 290, 424)
  await page.waitForTimeout(120)
  await snap(page, 'hold')
  assert.equal(await page.locator('.choice button:last-child.active').count(), 1)
  await send('touchEnd')
  assert.deepEqual(await read(page), state)
  await send('touchStart', 268, 424)
  await send('touchMove', 335, 410)
  await send('touchEnd')
  await turn(page, key, state.count - 1)
  assert.equal((await read(page)).prize, options[1].prize)
  await page.waitForSelector('.reveal')
  await page.waitForTimeout(700)
  await snap(page, 'prize')
  assert.equal(await page.textContent('h1'), names[1])
  await page.reload()
  await page.waitForSelector('.instant h1')
  assert.equal(await page.textContent('h1'), names[1])
  await page.context().close()
  console.log(
    'sweep, same pair on return, interrupted drag, choosing the alternative by pull, saved prize passed',
  )
}
async function promise() {
  const page = await open()
  const link = process.env.DEMO ? data : createLink([{ t: 'Dinner date' }])
  const key = 'petals:' + link.id
  await page.goto(process.env.DEMO || root + encode(link))
  await page.waitForSelector('canvas')
  await page.waitForTimeout(2600)
  await snap(page, 'one-start')
  assert.equal(await page.textContent('.hint'), 'tap three petals')
  for (let i = 0; i < 3; i++) {
    const point = await page.evaluate((j) => {
      const host = document.querySelector('.stage')
      for (let i = 0; i < 32; i++) {
        const x = 195 + 92 * Math.cos(2 * j + i * 0.2)
        const y = 350 + 92 * Math.sin(2 * j + i * 0.2)
        host.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y }))
        if (host.style.cursor === 'grab') return [x, y]
      }
    }, i)
    await page.touchscreen.tap(...point)
    await turn(page, key, i + 1)
    assert.equal((await read(page, key)).bud.length, i + 1)
    if (i === 2) {
      await page.waitForTimeout(420)
      await snap(page, 'one-lift')
    }
    await page.waitForTimeout(930)
    await snap(page, 'one-' + i)
    if (i === 0) {
      const before = await read(page, key)
      await page.reload()
      await page.waitForSelector('canvas')
      assert.deepEqual(await read(page, key), before)
      await page.waitForTimeout(240)
    }
  }
  await page.waitForSelector('.reveal')
  assert.equal(await page.textContent('h1'), link.prizes[0].t)
  await page.waitForTimeout(760)
  await snap(page, 'one-prize')
  await page.context().close()
  console.log('three taps, side bud, midgame reload, guaranteed prize passed')
}
try {
  if (process.argv[4] === 'layout') await layout()
  else if (process.argv[4] === 'creator') await creatorGame()
  else if (process.argv[4] === 'one') await promise()
  else {
    await swipe()
    if (!process.env.DEMO) await promise()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
