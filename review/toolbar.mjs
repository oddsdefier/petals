import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from 'vite'
import { encode } from '../src/url.ts'
import { args } from './gpu.mjs'

const dir = 'review/toolbar'
await mkdir(dir, { recursive: true })
const server = await preview({
  build: { outDir: process.argv[2] || 'dist' },
  preview: { host: '127.0.0.1', port: 4191 },
})
const engine = process.argv[3] || 'webkit'
const browser =
  engine === 'webkit'
    ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE })
    : await chromium.launch({ args })
const cases = process.argv[4] === 'before' ? ['before'] : ['prize', 'play', 'fallback']
try {
  const inspector = await browser.newPage()
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    deviceScaleFactor: 2,
  })
  page.on('pageerror', console.error)
  await page.addInitScript(() => {
    if (location.search === '?fallback') {
      HTMLCanvasElement.prototype.getContext = () => null
    }
    const finished = location.search !== '?play'
    const gone = finished ? Array.from({ length: 14 }, (_, i) => i) : []
    localStorage.setItem(
      'petals:toolbar',
      JSON.stringify({
        count: 14,
        seed: 91,
        prize: 0,
        gone,
        history: gone.map((_, i) => (i % 2 ? 'loves me' : 'loves me not')),
        finished,
      }),
    )
  })
  for (const mode of cases) {
    await page.goto(
      server.resolvedUrls.local[0] +
        '?' +
        mode +
        encode({ v: 1, id: 'toolbar', prizes: [{ t: 'Dinner date' }] }),
    )
    await page.waitForSelector(mode === 'fallback' ? '.stage>svg' : '.stage canvas', { timeout: 6000 })
    await page.evaluate(() => document.fonts.ready)
    // Make the fixed layout shorter than the screenshot surface, like a
    // translucent browser toolbar that exposes pixels below the layout.
    await page.addStyleTag({
      content: 'html { transform: translateZ(0); height:calc(100% - var(--toolbar)); }',
    })
    for (const bottom of mode === 'before' ? [97] : [97, 0, 45, 97]) {
      await page.evaluate(
        (px) => document.documentElement.style.setProperty('--toolbar', px + 'px'),
        bottom,
      )
      await page.waitForTimeout(240)
      const bounds = await page.evaluate(() => {
        const host = document.querySelector('.stage')
        const title = document.querySelector('.reveal')
        return {
          layout: host.clientHeight,
          drawing: host.firstElementChild.clientHeight,
          top: title?.getBoundingClientRect().top,
          scroll: document.documentElement.scrollHeight,
        }
      })
      assert.equal(bounds.layout, 844 - bottom)
      if (mode !== 'play') assert.ok(Math.abs(bounds.top - bounds.layout * 0.182) < 1)
      const shot = await page.screenshot({
        path: dir + '/' + engine + '-' + mode + '-' + bottom + '.png',
        scale: 'css',
      })
      // Use an independent page to inspect the captured pixels even with WebGL disabled.
      const missing = await inspector.evaluate(
        async ({ image, bottom }) => {
          const img = new Image()
          img.src = 'data:image/png;base64,' + image
          await img.decode()
          const canvas = document.createElement('canvas')
          canvas.width = img.width
          canvas.height = img.height
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0)
          const h = Math.max(bottom + 6, 10)
          const data = ctx.getImageData(canvas.width / 2 - 45, canvas.height - h, 90, h).data
          let missing = 0
          for (let row = 0; row < h; row++) {
            let green = false
            for (let x = 0; x < 90; x++) {
              const i = 4 * (row * 90 + x)
              if (data[i + 1] > data[i + 2] + 8 && data[i + 1] > data[i] + 6) green = true
            }
            if (!green) missing++
          }
          return missing
        },
        { image: shot.toString('base64'), bottom },
      )
      console.log(engine, mode, bottom, bounds, 'gap', missing)
      if (mode === 'before') assert.ok(missing > 80)
      else assert.equal(missing, 0)
    }
  }
} finally {
  await browser.close()
  await server.close()
}
