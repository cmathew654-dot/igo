// Blink check: cache off + throttled network, rAF probe for the first 1500 ms of the intro.
// Pass = zero frames where a wordmark is visible while its display face (600 + 400) is not loaded,
// and zero frames whose page background differs from that mode's --ground. Runs ?mode=linear and ?mode=cockpit. Writes qa/out/blink-check.json + blink.done.
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'qa/out'
mkdirSync(OUT, { recursive: true })
const FAMILY = 'Familjen Grotesk'
const result = { family: FAMILY, runs: [], pass: false }

const probe = (family) => {
  const frames = []
  const t0 = performance.now()
  const loaded = (w) => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && String(f.weight) === w && f.status === 'loaded')
  const tick = () => {
    const t = performance.now() - t0
    const wm = [...document.querySelectorAll('.wm')]
    const visible = wm.some((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el.closest('.intro') || el).opacity) > 0
    })
    const bg = document.body ? getComputedStyle(document.body).backgroundColor : getComputedStyle(document.documentElement).backgroundColor
    const intro = document.querySelector('.intro .wm')
    // while the intro rests on "IGO", the capitals must not move (no transition into the closed state)
    const resting = intro && intro.closest('.intro').dataset.phase === 'igo' && getComputedStyle(intro).visibility === 'visible'
    const tf = resting ? [...intro.querySelectorAll('.wm-word')].map((w) => getComputedStyle(w).transform).join('|') : null
    frames.push({ t: Math.round(t), visible, font600: loaded('600'), font400: loaded('400'), bg, tf })
    if (t < 1500) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.__frames = frames
}

const browser = await chromium.launch()
const server = await preview({ preview: { port: 4319, strictPort: true }, logLevel: 'error' })
try {
  for (const [mode, latency] of ['linear', 'cockpit'].flatMap((m) => [[m, 0], [m, 150]])) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    if (latency) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: 400 * 1024, uploadThroughput: 400 * 1024 })
    await page.addInitScript(probe, FAMILY)
    await page.goto(`http://localhost:4319/?mode=${mode}`)
    await page.waitForFunction(() => window.__frames && window.__frames.length && window.__frames.at(-1).t >= 1500, null, { timeout: 20000 })
    const frames = await page.evaluate(() => window.__frames)
    // this mode's --ground, normalised to rgb() through a scratch element
    const ground = await page.evaluate(() => {
      const el = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'background: var(--ground)' }))
      const c = getComputedStyle(el).backgroundColor
      el.remove()
      return c
    })
    const bad = frames.filter((f) => f.visible && !(f.font600 && f.font400))
    const white = frames.filter((f) => f.bg !== ground)
    const firstVisible = frames.find((f) => f.visible)
    const rest = frames.filter((f) => f.tf !== null)
    const moved = rest.filter((f, i) => i > 0 && f.tf !== rest[i - 1].tf).length
    result.runs.push({ mode, ground, latency_ms: latency, frames: frames.length, first_visible_ms: firstVisible?.t ?? null, visible_without_font: bad.length, non_ground_bg: white.length, resting_frames: rest.length, resting_moves: moved, sample_bad: bad.slice(0, 3), sample_bg: white.slice(0, 3) })
    await ctx.close()
  }
  result.pass = result.runs.every((r) => r.visible_without_font === 0 && r.non_ground_bg === 0 && r.resting_moves === 0 && r.first_visible_ms !== null)
} catch (e) {
  result.error = String(e && e.stack || e)
} finally {
  await browser.close()
  await new Promise((r) => server.httpServer.close(r))
  writeFileSync(`${OUT}/blink-check.json`, JSON.stringify(result, null, 2))
  writeFileSync(`${OUT}/blink.done`, 'done')
  process.exit(0)
}
