// Settle check: plays the full intro (motion on) and samples the desk regions' opacity every frame.
// Runs in both modes (?mode=linear, ?mode=cockpit). Pass = intro bg == body bg == that mode's --ground, and once the intro overlay is gone, the desk never dips below full opacity (no second reveal),
// and a skip (key press) still ends on a fully visible desk. Writes qa/out/settle-check.json + settle.done.
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'qa/out'
mkdirSync(OUT, { recursive: true })
const result = { runs: [], pass: false }

const probe = () => {
  const frames = []
  const t0 = performance.now()
  const tick = () => {
    const t = performance.now() - t0
    const intro = document.querySelector('.intro')
    const parts = [...document.querySelectorAll('.desk-head, .desk-band, .desk-split, .desk-dock, .lin-rail, .lin-side, .lin-main')]
    const minOpacity = parts.length ? Math.min(...parts.map((el) => Number(getComputedStyle(el).opacity))) : null
    frames.push({ t: Math.round(t), phase: intro ? intro.dataset.phase : 'gone', minOpacity })
    // first frame with the overlay up: both backgrounds must be this mode's --ground, or the lift flashes
    if (intro && !window.__bg) {
      const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'background: var(--ground)' }))
      window.__bg = { intro: getComputedStyle(intro).backgroundColor, body: getComputedStyle(document.body).backgroundColor, ground: getComputedStyle(probe).backgroundColor }
      probe.remove()
    }
    if (t < 6500) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.__frames = frames
}

const browser = await chromium.launch()
const server = await preview({ preview: { port: 4320, strictPort: true }, logLevel: 'error' })
try {
  for (const [mode, skipAt] of ['linear', 'cockpit'].flatMap((m) => [[m, null], [m, 1500]])) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
    const page = await ctx.newPage()
    await page.addInitScript(probe)
    await page.goto(`http://localhost:4320/?mode=${mode}`)
    if (skipAt) {
      await page.waitForTimeout(skipAt)
      await page.keyboard.press('Shift')
    }
    await page.waitForFunction(() => window.__frames && window.__frames.at(-1)?.t >= 6500, null, { timeout: 20000 })
    const frames = await page.evaluate(() => window.__frames)
    const bg = await page.evaluate(() => window.__bg ?? null)
    const lastIntro = frames.findLastIndex((f) => f.phase !== 'gone')
    const goneAt = lastIntro < 0 || lastIntro === frames.length - 1 ? -1 : lastIntro + 1
    const after = goneAt < 0 ? [] : frames.slice(goneAt)
    const dips = after.filter((f) => f.minOpacity !== null && f.minOpacity < 0.99)
    const last = frames.at(-1)
    result.runs.push({
      mode,
      run: skipAt ? `skip at ${skipAt} ms` : 'full intro',
      gone_at_ms: goneAt < 0 ? null : frames[goneAt].t,
      frames_after_gone: after.length,
      dip_frames_after_gone: dips.length,
      first_dip: dips[0] ?? null,
      final_min_opacity: last.minOpacity,
      intro_bg: bg?.intro ?? null,
      body_bg: bg?.body ?? null,
      ground: bg?.ground ?? null,
    })
    await ctx.close()
  }
  result.bg_pass = result.runs.every((r) => r.ground !== null && r.intro_bg === r.ground && r.body_bg === r.ground)
  const runPass = (full, skip) => full.gone_at_ms !== null && full.dip_frames_after_gone === 0 && full.final_min_opacity === 1 && skip.gone_at_ms !== null && skip.final_min_opacity === 1
  result.pass = result.bg_pass && runPass(result.runs[0], result.runs[1]) && runPass(result.runs[2], result.runs[3])
} catch (e) {
  result.error = String((e && e.stack) || e)
} finally {
  await browser.close()
  await new Promise((r) => server.httpServer.close(r))
  writeFileSync(`${OUT}/settle-check.json`, JSON.stringify(result, null, 2))
  writeFileSync(`${OUT}/settle.done`, 'done')
  process.exit(0)
}
