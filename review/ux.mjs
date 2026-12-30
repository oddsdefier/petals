import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { encode, decode } from '../src/url.ts'

const server = await preview({
  build: { outDir: process.argv[2] || 'dist' },
  preview: { host: '127.0.0.1', port: 4193 },
})
const origin = server.resolvedUrls.local[0]
const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: 'reduce',
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(5000)
try {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args)
    }
    window.writes = []
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text) => new Promise((resolve, reject) => window.writes.push({ text, resolve, reject })),
      },
    })
  })
  await page.goto(origin)
  const inputs = page.locator('input')
  const first = inputs.first()
  const paste = async (text) =>
    first.evaluate((el, text) => {
      el.select()
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
    }, text)
  const values = () => inputs.evaluateAll((rows) => rows.map((row) => row.value))
  const prizes = ['dinner', '電影', 'زهرة']
  await paste(prizes.join('\n\n'))
  assert.deepEqual(await values(), prizes)
  await page.getByRole('button', { name: 'remove prize 2' }).click()
  assert.deepEqual(await values(), [prizes[0], prizes[2]])
  assert.equal(await page.evaluate(() => document.activeElement.value), prizes[2])
  await page.locator('.undo').click()
  assert.deepEqual(await values(), prizes)
  await first.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.value), prizes[1])
  await inputs.nth(1).press('Shift+Enter')
  assert.equal(await inputs.count(), 4)
  await inputs.last().fill('😀'.repeat(81))
  assert.equal(await page.textContent('small:not(:empty)'), 'shorten by 1 character')
  await first.press('Control+Enter')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-invalid')), 'true')
  await inputs.last().fill(' snow ')
  const submit = page.locator('button[type=submit]')
  await submit.click()
  await submit.evaluate((el) => el.click())
  assert.equal(await page.evaluate(() => window.writes.length), 1)
  const link = await page.evaluate(() => window.writes[0].text)
  assert.deepEqual(
    decode(new URL(link).hash).prizes.map((p) => p.t),
    [...prizes, 'snow'],
  )
  await first.fill('breakfast')
  await page.evaluate(() => window.writes[0].resolve())
  assert.equal(await submit.textContent(), 'copy link')
  await submit.click()
  await page.evaluate(() => window.writes[1].resolve())
  assert.equal(await submit.textContent(), 'copied')
  await first.fill('café')
  assert.equal(await submit.textContent(), 'copy link')
  await first.press('Control+Enter')
  await page.evaluate(() => window.writes[2].reject())
  const area = page.locator('textarea')
  assert.ok(await area.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length))
  await area.press('Escape')
  assert.equal(await area.count(), 0)
  assert.ok(await submit.evaluate((el) => document.activeElement === el))
  await paste('a\n'.repeat(11))
  assert.equal(await first.inputValue(), 'café')
  assert.equal(await page.textContent('small:not(:empty)'), 'paste up to 7 prizes here')
  await paste('1\n2\n3\n4\n5\n6\n7')
  assert.equal(await inputs.count(), 10)
  assert.ok(await page.locator('.actions button').first().isDisabled())
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [768, 768],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await inputs.last().focus()
    await page.waitForTimeout(90)
    const rect = await page.locator('form').boundingBox()
    assert.ok(
      rect.x >= 0 && rect.y >= -0.5 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1,
      JSON.stringify(rect),
    )
    assert.ok(await page.locator('.actions').evaluate((el) => el.scrollWidth <= el.clientWidth))
    if (width === 320 || width === 568) await page.screenshot({ path: 'review/fields' + width + '.png' })
  }
  console.log('creator, paste, undo, validation, layout, clipboard and keyboard passed')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { value: 383, configurable: true })
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await inputs.last().focus()
  for (const target of [inputs.last(), submit]) {
    const rect = await target.boundingBox()
    assert.ok(rect.y >= 0 && rect.y + rect.height <= 383, JSON.stringify(rect))
  }
  await page.evaluate(() => {
    delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.goto(origin + encode({ v: 1, id: 'ux', prizes: [{ t: 'Dinner date' }] }))
  const stage = page.locator('.stage')
  await page.waitForSelector('.hint')
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('petals:ux')))
  await page.touchscreen.tap(195, 351)
  assert.equal((await read()).gone.length, 0)
  const point = await page.evaluate(() => {
    for (let x = 180; x <= 220; x += 4)
      for (let y = 260; y <= 320; y += 4) {
        if (document.elementFromPoint(x, y)?.getAttribute('stroke')) return [x, y]
      }
  })
  assert.ok(point)
  for (const interrupt of ['Escape', 'blur', 'resize']) {
    await page.mouse.move(...point)
    await page.mouse.down()
    assert.equal(await page.locator('.held').count(), 1)
    if (interrupt === 'Escape') await page.keyboard.press('Escape')
    else await page.evaluate((type) => window.dispatchEvent(new Event(type)), interrupt)
    await page.mouse.up()
    assert.equal(await page.locator('.held').count(), 0)
    assert.equal((await read()).gone.length, 0)
  }
  await stage.press('ArrowLeft')
  const selected = () => page.locator('path.chosen').getAttribute('transform')
  const before = await selected()
  await stage.press('ArrowRight')
  assert.notEqual(await selected(), before)
  await stage.press('ArrowLeft')
  assert.equal(await selected(), before)
  await page.screenshot({ path: 'review/keyboard.png' })
  await stage.press('Enter')
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('petals:ux')).gone.length === 1)
  assert.notEqual(await selected(), before)
  await page.waitForFunction(() => !document.querySelector('.phrase').textContent)
  // Simulate a background tab receiving the last pluck from another tab.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    const state = JSON.parse(localStorage.getItem('petals:ux'))
    const rest = Array.from({ length: state.count }, (_, i) => i).filter((i) => !state.gone.includes(i))
    while (state.bud.length < 3) {
      state.bud.push(rest[0])
      state.gone.push(rest.shift())
      state.history.push(state.history.at(-1) === 'loves me' ? 'loves me not' : 'loves me')
    }
    state.finished = true
    localStorage.setItem('petals:ux', JSON.stringify(state))
    window.dispatchEvent(new StorageEvent('storage', { key: 'petals:ux' }))
  })
  await page.waitForSelector('.reveal.instant')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Dinner date')
  await page.waitForTimeout(150)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await page.locator('.reveal button').count(), 1)
  console.log('visual viewport and hidden completion passed')
  await page.goto(origin + '#broken')
  await page.waitForSelector('.broken')
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1')
  await page.locator('.broken a').click()
  await page.waitForSelector('form')
  assert.deepEqual(errors, [])
  console.log('center guard, cancelled pulls, selection, phrase cleanup and recovery passed')
} finally {
  await browser.close()
  await server.close()
}
