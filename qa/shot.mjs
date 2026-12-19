// Visual QA: serves dist with Vite preview, drives the UI by data-testid, writes PNGs + report.json + shot.done.
// Run detached (see qa notes): node qa/shot.mjs            -> app captures
//                              node qa/shot.mjs ref        -> one 1440 capture of the AdvisorPrep reference
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'qa/out'
mkdirSync(OUT, { recursive: true })
const report = { captures: [], errors: [], overflow: [] }
const SIZES = { d: { width: 1440, height: 900 }, t: { width: 1024, height: 768 }, m: { width: 390, height: 844 } }

const browser = await chromium.launch()
let server
try {
  if (process.argv[2] === 'ref') {
    const page = await browser.newPage({ viewport: SIZES.d })
    await page.goto('https://cmathew654-dot.github.io/ria-meeting-prep-copilot/', { waitUntil: 'networkidle', timeout: 45000 })
    await page.screenshot({ path: `${OUT}/ref-advisorprep-1440.png` })
    await page.screenshot({ path: `${OUT}/ref-advisorprep-1440-full.png`, fullPage: true })
  } else {
    server = await preview({ preview: { port: 4317, strictPort: true }, logLevel: 'error' })
    const URL = 'http://localhost:4317/'

    async function open(size) {
      const ctx = await browser.newContext({ viewport: SIZES[size], reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      page.on('console', (m) => m.type() === 'error' && report.errors.push({ size, text: m.text() }))
      page.on('pageerror', (e) => report.errors.push({ size, text: String(e) }))
      page.on('request', (r) => !r.url().startsWith(URL) && !r.url().startsWith('data:') && !r.url().startsWith('blob:') && report.errors.push({ size, text: `external request ${r.url()}` }))
      await page.goto(URL + '?intro=0')
      await page.getByTestId('posture').waitFor()
      await page.waitForFunction(() => document.querySelector('[data-testid="signal-status"]')?.textContent !== 'REQUESTING')
      return page
    }
    const tid = (page, id) => page.getByTestId(id)
    async function scrubTo(page, bd) {
      await page.evaluate((bd) => {
        const el = document.querySelector('[data-testid="scrubber"]')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(bd))
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, bd)
      const day = await page.getByTestId('sim-day').innerText()
      if (!day.includes(String(bd))) report.errors.push({ size: 'runner', text: `scrub failed: ${day}` })
    }
    async function shot(page, name, size) {
      await page.waitForTimeout(150)
      const { sw, vw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }))
      if (sw !== vw) report.overflow.push({ name, sw, vw })
      await page.screenshot({ path: `${OUT}/${name}.png` })
      await page.screenshot({ path: `${OUT}/${name}-full.png`, fullPage: true })
      report.captures.push({ name, size, scrollWidth: sw, viewport: vw })
    }

    // 1440 desktop states
    let p = await open('d')
    await shot(p, 'd-c01-default', 'd')
    await tid(p, 'btn-place-hold').click()
    await tid(p, 'denial').waitFor()
    await shot(p, 'd-c01-denial', 'd')
    await tid(p, 'role-REGISTERED_PRINCIPAL_24').click()
    await tid(p, 'btn-place-hold').click()
    await tid(p, 'btn-extend-10').click()
    await tid(p, 'binding-note').waitFor()
    await scrubTo(p, 13)
    await p.evaluate(() => document.getElementById('clock-h').scrollIntoView())
    await shot(p, 'd-c01-sticky-rail-clock', 'd')
    await shot(p, 'd-c01-hold-binding-note', 'd')
    await p.keyboard.press('r')
    await tid(p, 'role-REGISTERED_PRINCIPAL_24').click()
    await tid(p, 'btn-place-hold').click()
    await scrubTo(p, 14)
    await shot(p, 'd-c01-hold-day14-dual', 'd')
    await scrubTo(p, 18)
    await p.locator('[data-status="EXPIRED_LOCKED"]').first().scrollIntoViewIfNeeded()
    await shot(p, 'd-c01-hold-expired-locked', 'd')
    await tid(p, 'regime-STANDALONE_RIA_CA').click()
    await shot(p, 'd-c01-standalone-ria', 'd')
    await tid(p, 'regime-DUAL_REG_BD_CA').click()
    await tid(p, 'tc-toggle').click()
    await tid(p, 'tc-rationale').fill('Trusted Contact is the nephew\'s mother and was on the call; possible involvement.')
    await tid(p, 'tc-submit').click()
    await shot(p, 'd-c01-tc-suppressed', 'd')
    await p.keyboard.press('3')
    await shot(p, 'd-c03', 'd')
    await p.keyboard.press('4')
    await tid(p, 'role-OPS_ANALYST').click()
    await tid(p, 'gate-escrow_callback').click()
    await tid(p, 'gate-wire_instructions_match').click()
    await tid(p, 'role-REGISTERED_PRINCIPAL_24').click()
    await tid(p, 'release-button').click()
    await shot(p, 'd-c04-cleared', 'd')
    await p.keyboard.press('r')
    await tid(p, 'adapter-OFFLINE').click()
    await tid(p, 'signal-unavailable').waitFor()
    await shot(p, 'd-c04-offline', 'd')
    await p.keyboard.press('1')
    await tid(p, 'btn-tamper').click()
    await tid(p, 'chain-verdict').waitFor()
    await shot(p, 'd-tamper-failure', 'd')
    await p.keyboard.press('r')
    await p.keyboard.press('e')
    await tid(p, 'packet-body').waitFor()
    await shot(p, 'd-exam-packet', 'd')
    await p.context().close()

    p = await open('t')
    await shot(p, 't-c01-default', 't')
    await tid(p, 'panel-tab-audit').click()
    await shot(p, 't-c01-audit-tab', 't')
    await p.context().close()

    p = await open('m')
    await shot(p, 'm-c01-default', 'm')
    await tid(p, 'role-REGISTERED_PRINCIPAL_24').click()
    await tid(p, 'btn-place-hold').click()
    await tid(p, 'btn-extend-10').click()
    await shot(p, 'm-c01-hold', 'm')
    await p.keyboard.press('e')
    await tid(p, 'packet-body').waitFor()
    await shot(p, 'm-exam-packet', 'm')
    await p.context().close()
  }
} catch (e) {
  report.errors.push({ size: 'runner', text: String(e && e.stack || e) })
} finally {
  await browser.close()
  if (server) await new Promise((r) => server.httpServer.close(r))
  writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
  writeFileSync(`${OUT}/shot.done`, 'done')
  process.exit(0)
}
