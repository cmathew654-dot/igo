// Wordmark intro filmstrip: one fresh context per frame (sessionStorage empty), real-time waits.
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'qa/out'
mkdirSync(OUT, { recursive: true })
// node qa/wordmark.mjs [prefix] [lastMs] -> frames every 500 ms from 0 to lastMs (default: the first 7-frame strip)
const PREFIX = process.argv[2] ?? 'wordmark'
const LAST = Number(process.argv[3] ?? 0)
const FRAMES = LAST ? Array.from({ length: LAST / 500 + 1 }, (_, i) => i * 500) : [0, 300, 600, 900, 1200, 1600, 2000]
const errors = []
const server = await preview({ preview: { port: 4318, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
try {
  for (const t of FRAMES) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto('http://localhost:4318/')
    await page.getByTestId('intro').waitFor({ state: 'attached' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(t)
    await page.screenshot({ path: `${OUT}/${PREFIX}-${String(t).padStart(4, '0')}.png` })
    await ctx.close()
  }
} catch (e) {
  errors.push(String(e && e.stack || e))
} finally {
  await browser.close()
  await new Promise((r) => server.httpServer.close(r))
  writeFileSync(`${OUT}/wordmark-report.json`, JSON.stringify({ errors }, null, 2))
  writeFileSync(`${OUT}/wordmark.frames`, 'done')
  process.exit(0)
}
