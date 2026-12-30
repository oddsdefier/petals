import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import { encode } from '../src/url.ts'
import { preview } from 'vite'
const server = await preview({
  build: { outDir: process.env.OUT_DIR || 'dist' },
  preview: { host: '127.0.0.1', port: 4197 },
})
const browser = await chromium.launch({ args })
try {
  for (const [width, height, dpr] of [
    [390, 844, 2],
    [1440, 900, 1],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr })
    await page.addInitScript(() => {
      localStorage.setItem(
        'petals:perf',
        JSON.stringify({
          mode: 'catch',
          seed: 42,
          count: 16,
          prize: 0,
          gone: [],
          history: [],
          finished: false,
          breezeDone: true,
        }),
      )
      const gl = WebGL2RenderingContext.prototype
      let calls = 0,
        tris = 0,
        last = 0
      for (const type of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) {
        const original = gl[type]
        gl[type] = function (...params) {
          calls++
          if (params[0] === 4)
            tris +=
              (params[type.includes('Arrays') ? 2 : 1] / 3) *
              (type.endsWith('Instanced') ? params.at(-1) : 1)
          return original.apply(this, params)
        }
      }
      const raf = window.requestAnimationFrame
      window.framesLog = []
      let forced = 0
      window.requestAnimationFrame = (fn) =>
        raf.call(window, (now) => {
          calls = tris = 0
          const start = performance.now()
          if (window.forceSlow) forced += 35
          fn(now + forced)
          if (calls)
            window.framesLog.push({
              now,
              dt: last ? now - last : 0,
              calls,
              tris,
              js: performance.now() - start,
            })
          last = now
        })
    })
    await page.goto(
      server.resolvedUrls.local[0] + encode({ v: 1, id: 'perf', prizes: [{ t: 'Dinner date' }] }),
    )
    await page.waitForSelector('canvas')
    console.log(
      width,
      height,
      dpr,
      await page.evaluate(() => {
        const g = document.querySelector('canvas').getContext('webgl2')
        return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
      }),
    )
    await page.waitForTimeout(1150)
    await page.keyboard.press('Tab')
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Enter')
      await page.waitForTimeout(480)
    }
    await page.waitForTimeout(1000)
    console.log(
      await page.evaluate(() => {
        const all = window.framesLog
        const stable = all.slice(12)
        const times = stable.map((f) => f.dt).sort((a, b) => a - b)
        window.forceSlow = true
        return {
          frames: all.length,
          skips: all
            .filter((f) => f.dt > 32)
            .map((f) => [Math.round(f.now), Math.round(f.dt), +f.js.toFixed(1)])
            .slice(0, 8),
          first: all[0],
          maxCalls: Math.max(...all.map((f) => f.calls)),
          maxTris: Math.max(...all.map((f) => f.tris)),
          slowest: Math.max(...all.map((f) => f.dt)),
          fps: (times.length * 1000) / times.reduce((a, b) => a + b, 0),
          p95: times[Math.floor(0.95 * times.length)],
          worstWarm: times.at(-1),
        }
      }),
    )
    await page.waitForTimeout(4300)
    console.log('adaptive quality', await page.evaluate(() => window.framesLog.at(-1)))
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
