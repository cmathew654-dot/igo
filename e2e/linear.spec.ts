import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { OUT, loadRow, openLinear, scrubTo, shot, watch } from './helpers'

let w: ReturnType<typeof watch>
test.beforeEach(async ({ page }) => {
  w = watch(page)
  await openLinear(page)
  await expect(page.getByTestId('check-signal')).not.toHaveAttribute('data-state', 'DUE')
})
test.afterEach(() => {
  expect(w.errors, 'console + page errors').toEqual([])
  expect(w.external, 'external requests').toEqual([])
})

const ledgerRows = (page: import('@playwright/test').Page) => page.locator('[data-testid^="ledger-row-"]')

test('linear is the default: calm Overview without debug noise or cockpit clutter', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'linear')
  await expect(page.getByTestId('tab-overview')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('verdict')).toHaveText('Hold $185,000 wire pending review.')
  await expect(page.getByTestId('summary')).toContainText('Arthur Halstead (78, CA)')
  await expect(page.getByTestId('chip-status')).toHaveText('Hold recommended')
  await expect(page.getByTestId('chip-deadline')).toHaveText('Hold clock not started yet')
  await expect(page.getByTestId('chip-tc')).toContainText('Sister Margaret')
  await expect(page.getByTestId('chip-signal')).toHaveCount(0)
  await expect(page.getByTestId('chip-ledger')).toHaveCount(0)
  await expect(page.getByTestId('chip-aggregate')).toHaveCount(0)
  for (const sel of ['[data-testid^="conveyor-block-"]', '[data-testid="ax-treemap"]', '[data-testid="ax-outflow"]', '.desk-matrix', '[data-testid="flow-panel"]', '[data-testid="header"]'])
    await expect(page.locator(sel), sel).toHaveCount(0)
})

test('M toggles to Cockpit and back without losing the audit log, the preview day or the case', async ({ page }, info) => {
  await loadRow(page, 'C01')
  await page.getByTestId('tab-activity').click()
  await page.getByTestId('btn-tamper').click()
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'false')
  const n = await ledgerRows(page).count()
  expect(n).toBeGreaterThan(0)
  await page.getByTestId('tab-flow').click()
  await expect(page.getByTestId('flow-panel')).toHaveAttribute('data-renderer', /^(webgl|svg)$/)
  await scrubTo(page, 16)
  mkdirSync(OUT, { recursive: true })
  await page.screenshot({ path: `${OUT}/e2e-${info.project.name}-linear-flow.png` })

  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('m')
  await expect(page.getByTestId('header')).toBeVisible()
  await expect(page).toHaveURL(/mode=cockpit/)
  await expect(page.getByTestId('sim-day')).toHaveText('Day 16')
  await expect(ledgerRows(page)).toHaveCount(n)
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'false')

  await page.getByTestId('mode-linear').click()
  await expect(page.getByTestId('linear-shell')).toBeVisible()
  await expect(page).toHaveURL(/mode=linear/)
  await expect(page.getByTestId('sim-day')).toHaveText('Day 16')
  await page.getByTestId('tab-overview').click()
  await expect(page.getByTestId('chip-ledger')).toContainText('tampered')
  await page.getByTestId('tab-activity').click()
  await expect(ledgerRows(page)).toHaveCount(n)
  await page.getByTestId('btn-restore').click()
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'true')
})

test('keyboard: J/K and arrows step cases, Ctrl+K palette runs a command, Escape closes it', async ({ page }) => {
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('j')
  await expect(page.getByTestId('case-row-C02')).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByTestId('case-row-C03')).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('k')
  await expect(page.getByTestId('case-row-C02')).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('4')
  await expect(page.getByTestId('case-row-C04')).toHaveAttribute('aria-current', 'true')

  await page.keyboard.press('Control+k')
  await expect(page.getByTestId('palette')).toBeVisible()
  await page.getByTestId('palette-input').fill('rules')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('palette')).toHaveCount(0)
  await expect(page.getByTestId('tab-rules')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('rule-heatmap')).toBeVisible()
  await expect(page.locator('.desk-matrix')).toBeHidden()
  await page.locator('[data-testid="rules-matrix-fold"] > summary').click()
  await expect(page.locator('.desk-matrix')).toBeVisible()

  await page.keyboard.press('Control+k')
  await expect(page.getByTestId('palette')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('palette')).toHaveCount(0)

  // R resets in linear too: the preview day returns to Day 0
  await page.getByTestId('tab-flow').click()
  await scrubTo(page, 16)
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('r')
  await expect(page.getByTestId('sim-day')).toHaveText('Day 0')
})

// ---------- Pass 2: the Overview body and the Signals walk ----------

type Page = import('@playwright/test').Page
const ov = (page: Page) => page.getByTestId('overview')
const act = (page: Page, label: string) => page.getByTestId(`action-${label}`)
const reason = (page: Page, label: string) => page.getByTestId(`reason-${label}`)

/** Clicks a sidebar control (role, regime), opening the drawer below 1024 px and closing it after. */
async function sidebar(page: Page, testid: string) {
  const el = page.getByTestId(testid)
  const drawer = page.viewportSize()!.width < 1024 // the sidebar is a drawer below 1024 px
  if (drawer) {
    await page.getByTestId('rail-queue').click({ timeout: 5000 })
    await expect(page.getByTestId('linear-shell')).toHaveAttribute('data-drawer', 'true')
  }
  await el.click({ timeout: 5000 })
  await expect(el.locator('input')).toBeChecked()
  if (drawer) await page.locator('.lin-scrim').click({ position: { x: page.viewportSize()!.width - 8, y: 8 }, timeout: 5000 })
  await expect(page.getByTestId('linear-shell')).not.toHaveAttribute('data-drawer', 'true')
}

test('C01 Overview: diff, calendar deadlines, and cross-account structuring switch', async ({ page }, info) => {
  await expect(page.getByTestId('diff').locator('tbody tr')).toHaveCount(4)
  await expect(page.getByTestId('deadlines')).toContainText('Mon Dec 21')
  await expect(page.getByTestId('deadlines')).toContainText('Mon Jan 11')
  await expect(page.getByTestId('approve-bar')).toHaveAttribute('data-status', 'blocked')
  await expect(page.getByTestId('approve-status')).toHaveText('4 steps remaining')
  await expect(act(page, 'Approve')).toBeDisabled()
  await expect(act(page, 'Approve')).toHaveText('Approve Wire')
  await shot(page, info, 'linear-c01-overview')
  await page.getByTestId('structuring-toggle').click()
  await expect(page.getByTestId('structuring-toggle').locator('input')).toBeChecked()
  await expect(page.getByTestId('chip-aggregate')).toHaveText('3 prior transfers · 3 accounts: $139.7K')
  await expect(page.getByTestId('structuring-detail').locator('tbody tr')).toHaveCount(3)
  await expect(page.getByTestId('structuring-detail')).toContainText('$324,700')
  await shot(page, info, 'linear-overview-splits')
})

test('deadlines: Place Hold reveals tracker and contextual extensions; demo date fold scrubs forward', async ({ page }, info) => {
  await sidebar(page, 'role-REGISTERED_PRINCIPAL_24')
  await page.getByTestId('clock-finra2165_hold_expiry').click()
  await expect(reason(page, 'Place hold')).toHaveValue('')
  await expect(act(page, 'Place hold')).toBeDisabled()
  await reason(page, 'Place hold').fill('New Wyoming LLC payee, contact details changed this week; nephew pushing.')
  await act(page, 'Place hold').click()
  await expect(ov(page)).toHaveAttribute('data-desk', 'HOLD_ACTIVE_INIT')
  await expect(page.getByTestId('deadlines')).toContainText('Mon Jan 11, 2027')
  await expect(page.getByRole('progressbar', { name: 'Hold progress' })).toBeVisible()

  await expect(page.getByTestId('clock-ext-internal')).toHaveAttribute('data-state', 'DUE')
  await page.getByTestId('clock-ext-internal').click()
  await page.getByTestId('use-suggestion-+10 bd').click()
  await act(page, '+10 bd').click()
  await expect(ov(page)).toHaveAttribute('data-desk', 'HOLD_EXT_INTERNAL')
  await page.getByTestId('clock-ext-ca').click()
  await expect(reason(page, 'Log agency extension request')).not.toHaveValue('')
  await act(page, 'Log agency extension request').click()
  await expect(page.getByTestId('deadlines')).toContainText('Tue Jan 26, 2027')

  await scrubTo(page, 16)
  await expect(ov(page)).toHaveAttribute('data-desk', 'HOLD_EXT_INTERNAL')
  await expect(page.getByTestId('clock-ext-agency')).toHaveAttribute('data-state', 'DUE')
  await expect(page.getByTestId('clock-ext-agency')).toBeEnabled()
  await shot(page, info, 'linear-clock')

  await sidebar(page, 'regime-STANDALONE_RIA_CA')
  await expect(page.getByTestId('clock-ext-agency')).toHaveCount(0)
  await expect(page.getByTestId('deadlines')).toContainText('no self-extension')
  await sidebar(page, 'regime-DUAL_REG_BD_CA')
  await expect(page.getByTestId('clock-ext-agency')).toBeVisible()
})

test('Activity tamper shows error chip on Overview; Restore and Verify clear it', async ({ page }, info) => {
  await page.getByTestId('tab-activity').click()
  await page.getByTestId('btn-tamper').click()
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'false')
  await page.getByTestId('tab-overview').click()
  await expect(page.getByTestId('chip-ledger')).toContainText('Audit log tampered')
  await expect(page.getByTestId('check-chain')).toHaveAttribute('data-state', 'BLOCKED')
  await shot(page, info, 'linear-tamper')
  await page.getByTestId('tab-activity').click()
  await page.getByTestId('btn-restore').click()
  await page.getByTestId('btn-verify').click()
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'true')
  await page.getByTestId('tab-overview').click()
  await expect(page.getByTestId('chip-ledger')).toHaveCount(0)
  await expect(page.getByTestId('check-chain')).toHaveAttribute('data-state', 'CLEARED')
})

test('Signals Offline: timed out JSON and amber ticks; Approve Wire stays disabled and counts the blocker', async ({ page }, info) => {
  await loadRow(page, 'C04')
  await expect(page.getByTestId('approve-status')).toHaveText('1 step remaining')
  await page.getByTestId('tab-signals').click()
  await page.getByTestId('adapter-OFFLINE').click()
  await expect(page.getByTestId('signal-json')).toContainText('"status": "TIMEOUT"')
  await expect(page.getByTestId('signal-status')).toHaveText(/^Timed out · \d+ ms · /)
  const adapter = page.getByTestId('ax-adapter')
  await expect(adapter.locator('[data-status="TIMEOUT"]')).toHaveCount(6)
  await expect(adapter.locator('[data-status="TIMEOUT"]').first()).toHaveCSS('background-color', 'rgb(240, 191, 0)')
  await shot(page, info, 'linear-offline')
  await page.getByTestId('tab-overview').click()
  await expect(page.getByTestId('chip-signal')).toHaveText('Identity check offline — manual review')
  await expect(page.getByTestId('check-signal')).toHaveAttribute('data-state', 'BLOCKED')
  await expect(page.getByTestId('approve-status')).toHaveText('2 steps remaining')
  await expect(act(page, 'Approve')).toBeDisabled()
  await page.getByTestId('approve-bar').scrollIntoViewIfNeeded()
  await shot(page, info, 'linear-offline-overview')
})

test('C04 clears through the checklist with the right roles; Approve Wire turns green', async ({ page }, info) => {
  await loadRow(page, 'C04')
  await page.getByTestId('tab-signals').click()
  await page.getByTestId('adapter-CLEAN').click()
  await expect(page.getByTestId('signal-status')).not.toContainText('Checking')
  await page.getByTestId('tab-overview').click()
  await expect(page.getByTestId('check-signal')).toHaveAttribute('data-state', 'CLEARED')

  // the ops analyst logs the callback; a principal who cleared no gate approves
  await page.getByTestId('check-gate-escrow_callback').getByRole('button').click()
  await act(page, 'Log Callback').click()
  await expect(page.getByTestId('check-gate-escrow_callback')).toHaveAttribute('data-state', 'CLEARED')
  await expect(page.getByTestId('approve-bar')).toHaveAttribute('data-status', 'ready')
  await sidebar(page, 'role-REGISTERED_PRINCIPAL_24')
  await reason(page, 'Approve').fill('Callback ok')
  await expect(act(page, 'Approve')).toBeDisabled()
  await reason(page, 'Approve').fill('Escrow callback verified with the title officer; closing documented in Nov.')
  await expect(act(page, 'Approve')).toBeEnabled()
  await act(page, 'Approve').click()
  await expect(page.getByTestId('approve-bar')).toHaveAttribute('data-status', 'released')
  await expect(page.getByTestId('approve-status')).toHaveText('Released · Fri Dec 18, 2026')
  await expect(ov(page)).toHaveAttribute('data-desk', 'CLEARED_APPROVED')
  await expect(page.getByTestId('case-row-C04')).toContainText('Cleared')
  await page.getByTestId('approve-bar').scrollIntoViewIfNeeded()
  await shot(page, info, 'linear-c04-cleared')
})

test('M keeps the active case and scrub day across modes', async ({ page }) => {
  await loadRow(page, 'C03')
  await scrubTo(page, 9)
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('m')
  await expect(page.getByTestId('header')).toBeVisible()
  await expect(page.getByTestId('conveyor-block-C03')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('sim-day')).toHaveText('Day 9')
  await page.keyboard.press('m')
  await expect(page.getByTestId('linear-shell')).toBeVisible()
  await expect(page.getByTestId('case-row-C03')).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('sim-day')).toHaveText('Day 9')
})

// ---------- Chart pass 1: the ECharts rule heatmap on the Rules tab ----------

const heat = (page: Page) => page.getByTestId('rule-heatmap')
const scores = (page: Page) => heat(page).getAttribute('data-scores')
const stage = async (page: Page, id: string, col: number) => (await scores(page))!.split('|').find((r) => r.startsWith(`${id}:`))!.split(':')[1].split(' ')[col]

/** Clicks the (row, col) square: the pixel comes from the wrapper box and the grid insets it publishes. */
async function clickSquare(page: Page, row: number, col: number) {
  await expect(heat(page).locator('canvas').first()).toBeVisible()
  const [t, r, b, l] = (await heat(page).getAttribute('data-grid'))!.split(' ').map(Number)
  const box = (await heat(page).boundingBox())!
  await page.mouse.click(box.x + l + ((box.width - l - r) / 6) * (col + 0.5), box.y + t + ((box.height - t - b) / 4) * (row + 0.5))
}

async function openRules(page: Page) {
  await page.getByTestId('tab-rules').click()
  await expect(heat(page)).toHaveAttribute('data-scores', /^C01:.*\|C04:/)
}

test('heatmap: the chunk stays off the Overview; on Rules it follows the regime', async ({ page }, info) => {
  const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').some((e) => /RuleHeatmap/.test(e.name)))
  expect(await fetched()).toBe(false)
  await openRules(page)
  expect(await fetched()).toBe(true)
  await expect(heat(page)).toHaveAttribute('role', 'img')
  await expect(heat(page)).toHaveAttribute('aria-label', /C01: \d+ blocked, \d+ due/)
  await shot(page, info, 'linear-rules-heatmap')

  const dual = await scores(page)
  await sidebar(page, 'regime-BROKER_DEALER_FINRA')
  await expect(heat(page)).not.toHaveAttribute('data-scores', dual!)
  const bd = await scores(page)
  await sidebar(page, 'regime-STANDALONE_RIA_CA')
  await expect(heat(page)).not.toHaveAttribute('data-scores', bd!)
  await expect(heat(page)).not.toHaveAttribute('data-scores', dual!)
  await sidebar(page, 'regime-DUAL_REG_BD_CA')
  await expect(heat(page)).toHaveAttribute('data-scores', dual!)
})

test('heatmap: Offline adds a blocker to C01 Release checks; Tamper moves the row and Restore + Verify bring it back', async ({ page }) => {
  await openRules(page)
  const gate = await stage(page, 'C01', 5)
  expect(gate).toMatch(/^3\.\d+$/)
  const n = Number(gate.split('.')[1])

  await page.getByTestId('tab-signals').click()
  await page.getByTestId('adapter-OFFLINE').click()
  await expect(page.getByTestId('signal-status')).toHaveText(/^Timed out/)
  await openRules(page)
  expect(await stage(page, 'C01', 5)).toBe(`3.${n + 1}`)
  await page.getByTestId('tab-signals').click()
  await page.getByTestId('adapter-ANOMALY').click()
  await expect(page.getByTestId('signal-status')).not.toContainText('Checking')
  await openRules(page)
  expect(await stage(page, 'C01', 5)).toBe(gate)

  const before = (await scores(page))!.split('|')[0]
  await page.getByTestId('tab-activity').click()
  await page.getByTestId('btn-tamper').click()
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'false')
  await openRules(page)
  expect((await scores(page))!.split('|')[0]).not.toBe(before)
  await page.getByTestId('tab-activity').click()
  await page.getByTestId('btn-restore').click()
  await page.getByTestId('btn-verify').click()
  await expect(page.getByTestId('chain-verdict')).toHaveAttribute('data-ok', 'true')
  await openRules(page)
  expect((await scores(page))!.split('|')[0]).toBe(before)
})

test('heatmap: a click opens the statute detail bar; a click on another row switches the case', async ({ page }, info) => {
  await openRules(page)
  await expect(page.getByTestId('detail-bar')).toHaveCount(0)
  await clickSquare(page, 0, 1)
  const bar = page.getByTestId('detail-bar')
  await expect(bar).toBeVisible()
  await expect(bar.locator('dt', { hasText: 'Citation' })).toBeVisible()
  await expect(bar.locator('dt:has-text("Citation") + dd')).not.toBeEmpty()
  await expect(bar).toContainText('2165')
  await page.mouse.move(2, 2)
  await expect(page.locator('.lin-heat-tip')).toBeHidden()
  await shot(page, info, 'linear-rules-heatmap-detail')

  await clickSquare(page, 1, 0)
  await expect(page.getByTestId('case-row-C02')).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('detail-bar')).toBeVisible()
  await expect(page.getByTestId('detail-bar').locator('dt:has-text("Citation") + dd')).not.toBeEmpty()
})

// ---------- Chart pass 2: the Observable Plot outlier scatter on Signals and Flow ----------

const scatter = (page: Page) => page.getByTestId('outlier-scatter')
const yOf = async (page: Page, sel: string) => {
  const b = (await scatter(page).locator(sel).first().boundingBox())!
  return b.y + b.height / 2
}

test('scatter: the chunk stays off the Overview; C01 Signals puts the $185K wire above the $10K median', async ({ page }, info) => {
  const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').some((e) => /OutlierScatter/.test(e.name)))
  expect(await fetched()).toBe(false)
  await page.getByTestId('tab-signals').click()
  await expect(scatter(page).locator('svg')).toHaveCount(1)
  expect(await fetched()).toBe(true)
  expect(Number(await scatter(page).getAttribute('data-baseline'))).toBeGreaterThan(0)
  await expect(scatter(page)).toHaveAttribute('data-splits', '0')
  await expect(scatter(page).locator('g[aria-description="median"] line')).toHaveCount(1)
  expect(await yOf(page, 'g[aria-description="active"] circle')).toBeLessThan(await yOf(page, 'g[aria-description="median"] line'))
  await expect(page.locator('.lin-scatter-tag')).toHaveText('Sample 12-mo history')
  await expect(page.getByTestId('signal-json')).toBeHidden()
  await page.locator('.lin-raw > summary').click()
  await expect(page.getByTestId('signal-json')).toBeVisible()
  await page.locator('.lin-raw > summary').click()
  await scatter(page).locator('g[aria-description="active"] circle').hover()
  await expect(scatter(page).locator('g[aria-label="tip"] path').first()).toHaveCSS('fill', 'rgb(25, 29, 32)')
  await expect(scatter(page)).toContainText('C01 request · $185,000')
  await scatter(page).screenshot({ path: `${OUT}/e2e-${info.project.name}-linear-signals-scatter-tip.png` })
  await shot(page, info, 'linear-signals-scatter')
  await page.mouse.move(2, 2)

  const sw = page.getByTestId('structuring-toggle-scatter')
  await sw.click()
  await expect(scatter(page)).toHaveAttribute('data-splits', '3')
  await expect(scatter(page).locator('g[aria-description="split"][stroke="#f0bf00"] circle')).toHaveCount(3)
  await expect(scatter(page).locator('g[aria-description="threshold"] line')).toHaveCount(1)
  await shot(page, info, 'linear-signals-scatter-splits')
  await sw.click()
  await expect(scatter(page)).toHaveAttribute('data-splits', '0')
  await expect(scatter(page).locator('g[aria-description="split"] circle')).toHaveCount(0)

  for (const [mode, fill] of [['CLEAN', '#27a644'], ['OFFLINE', '#f0bf00'], ['ANOMALY', '#eb5757']]) {
    await page.getByTestId(`adapter-${mode}`).click()
    await expect(scatter(page)).toHaveAttribute('data-active-fill', fill)
    await expect(scatter(page).locator(`g[aria-description="active"][fill="${fill}"] circle`)).toHaveCount(1)
  }
})

test('scatter: C02 has no median on file, so no baseline, no median line and an honest note', async ({ page }, info) => {
  await loadRow(page, 'C02')
  await page.getByTestId('tab-signals').click()
  await expect(scatter(page).locator('svg')).toHaveCount(1)
  await expect(scatter(page)).toHaveAttribute('data-baseline', '0')
  await expect(scatter(page).locator('g[aria-description="median"]')).toHaveCount(0)
  await expect(page.locator('.lin-scatter-tag')).toHaveCount(0)
  await expect(page.getByTestId('structuring-toggle-scatter')).toHaveCount(0)
  await expect(scatter(page).locator('g[aria-description="note"]')).toContainText(/No trailing 12-month disbursement\s*median on file/)
  await shot(page, info, 'linear-signals-scatter-c02')
})

test('scatter: the Flow tab shows it alongside the flow graph', async ({ page }, info) => {
  await page.getByTestId('tab-flow').click()
  await expect(scatter(page).locator('svg')).toHaveCount(1)
  await expect(page.getByTestId('flow-panel')).toHaveAttribute('data-renderer', /^(webgl|svg)$/)
  await shot(page, info, 'linear-flow-scatter')
})
