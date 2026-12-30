import { args } from './gpu.mjs'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
const dir = 'review/' + (process.argv[2] || 'latest')
await mkdir(dir, { recursive: true })
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5184 } })
await server.listen()
const browser = await chromium.launch({ args })
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 960 } })
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  await page.goto(server.resolvedUrls.local[0] + 'study.html' + (process.argv[3] || ''))
  await page.waitForFunction(() => !!window.draw)
  for (const mode of ['front', 'quarter', 'side', 'close', 'three']) {
    await page.evaluate((mode) => window.draw(mode), mode)
    await page.screenshot({ path: dir + '/' + mode + '.png' })
  }
} finally {
  await browser.close()
  await server.close()
}
