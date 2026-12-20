import { expect, test, type Page } from '@playwright/test'
import { CASES, loadCase, open, scrubTo, setRegime, setRole, shot, signalSettled, watch } from './helpers'

// Case 01 truth is from the engine on the NYSE calendar. Request Wed Dec 16, 2026 2:10 PM PT is after the 1:00 PM PT
// cutoff, so Day 0 = Thu Dec 17, 2026. Holidays crossed: Dec 25, Jan 1, Jan 18 (MLK), Feb 15 (Presidents' Day).
const DEFAULT_STATE = { C01: 'MANUAL_HOLD_PENDING', C02: 'MANUAL_HOLD_PENDING', C03: 'MANUAL_HOLD_PENDING', C04: 'FAST_PATH_REVIEW' } as const

let w: ReturnType<typeof watch>
test.beforeEach(async ({ page }) => {
  w = watch(page)
  await open(page)
  await signalSettled(page)
})
test.afterEach(() => {
  expect(w.errors, 'console + page errors').toEqual([])
  expect(w.external, 'external requests').toEqual([])
})

const cell = (page: Page, id: string) => page.getByTestId(`cell-${id}`)
const deskState = (page: Page) => page.getByTestId('desk-state')
const act = (page: Page, label: string) => page.getByTestId(`action-${label}`)
const reason = (page: Page, label: string) => page.getByTestId(`reason-${label}`)

test('cases 1-4 load by key and by conveyor click, each with its desk state', async ({ page }) => {
  for (const [i, id] of CASES.entries()) {
    await page.keyboard.press(String(i + 1))
    await expect(page.getByTestId(`conveyor-block-${id}`)).toHaveAttribute('aria-pressed', 'true')
    await signalSettled(page)
    await expect(deskState(page)).toHaveText(DEFAULT_STATE[id])
  }
  for (const id of [...CASES].reverse()) {
    await loadCase(page, id)
    await expect(deskState(page)).toHaveText(DEFAULT_STATE[id])
    await expect(page.locator('.desk-caption-id')).toHaveText(id)
  }
})

test('C03 2165 is exempt; C02 estate docs are Release Gate cells', async ({ page }) => {
  await loadCase(page, 'C03')
  await expect(cell(page, 'trig-FINRA_2165')).toHaveAttribute('data-state', 'EXEMPT')
  await loadCase(page, 'C02')
  for (const g of ['death_certificate', 'letters_testamentary', 'beneficiary_claim_form', 'counsel_review_memo']) {
    await expect(page.getByTestId('col-release').getByTestId(`cell-gate-${g}`)).toHaveAttribute('data-state', 'BLOCKED')
  }
})

test('regime: RIA · CA drops the FINRA extensions; SOC 342 is N/A under every regime', async ({ page }) => {
  for (const r of ['DUAL_REG_BD_CA', 'BROKER_DEALER_FINRA', 'STANDALONE_RIA_CA'] as const) {
    await setRegime(page, r)
    await expect(cell(page, 'rep-soc342')).toHaveAttribute('data-state', 'N/A_REGIME')
  }
  await expect(cell(page, 'ext-internal')).toHaveAttribute('data-state', 'N/A_REGIME')
  await expect(cell(page, 'ext-agency')).toHaveAttribute('data-state', 'N/A_REGIME')
  await expect(cell(page, 'trig-FINRA_2165')).toHaveAttribute('data-state', 'N/A_REGIME')
})

test('structuring: three cross-account transfers roll up to $139,700', async ({ page }) => {
  await page.getByTestId('structuring-toggle').click()
  await expect(page.getByTestId('rolling-aggregate')).toContainText('$139,700')
})

test('telemetry: C01 shows prior total plus today; cross-account transfers add count and accounts', async ({ page }) => {
  const tm = page.getByTestId('telemetry-rolling')
  await expect(tm).toHaveText('Prior 5-bd: $0 · +$185K today')
  await page.getByTestId('structuring-toggle').click()
  await expect(tm).toHaveText('Prior 5-bd: $139.7K (3 transfers · 3 accounts) · +$185K today')
  await expect(tm.locator('.desk-tm-sim')).toHaveCSS('color', 'rgb(120, 162, 212)')
})

test('analytics: the outflow chart follows the cross-account structuring toggle', async ({ page }) => {
  const rolling = page.getByTestId('ax-bar-rolling')
  await expect(page.getByTestId('ax-bar-median')).toContainText('$10K')
  await expect(page.getByTestId('ax-bar-request')).toContainText('$185K 18.5×')
  await expect(rolling).toContainText('$0')
  await expect(rolling).not.toHaveAttribute('data-sim')
  await page.getByTestId('structuring-toggle').click()
  await expect(rolling).toContainText('$139.7K')
  await expect(rolling).toHaveAttribute('data-sim', 'true')
  await expect(page.getByTestId('ax-outflow')).toContainText('3 transfers across 3 accounts ($139.7K)')
  await page.getByTestId('structuring-toggle').click()
  await expect(rolling).toContainText('$0')
})

test('analytics: a treemap tile selects its case', async ({ page }) => {
  await expect(page.getByTestId('ax-tile-C01')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('ax-tile-C02').click()
  await expect(page.locator('.desk-caption-id')).toHaveText('C02')
  await expect(page.locator('.desk-title')).toHaveText('Deceased-owner IRA, contested beneficiary')
  await expect(page.getByTestId('ax-tile-C02')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('conveyor-block-C02')).toHaveAttribute('aria-pressed', 'true')
})

test('analytics: Offline mode shows TIMEOUT ticks and the offline readout', async ({ page }) => {
  const adapter = page.getByTestId('ax-adapter')
  await expect(adapter.locator('[data-status="TIMEOUT"]')).toHaveCount(0)
  await expect(page.getByTestId('ax-adapter-readout')).toHaveText('ANOMALY · 412 ms · HIGH')
  await page.getByTestId('adapter-OFFLINE').click()
  await signalSettled(page)
  await expect(page.getByTestId('ax-adapter-readout')).toHaveText('OFFLINE · 2500 ms · UNKNOWN')
  await expect(adapter.locator('[data-status="TIMEOUT"]')).toHaveCount(6)
  await expect(adapter.locator('.ax-tick').last()).toHaveAttribute('aria-label', 'Check 24 of 24: TIMEOUT')
  await expect(adapter).toContainText('18/24 OK · 6 TIMEOUT')
})

test('Case 01: typed hold reason, extensions, scrub walk 0 → 16 → 26 → 56', async ({ page }, info) => {
  await shot(page, info, 'c01-default')
  await setRole(page, 'REGISTERED_PRINCIPAL_24')

  // Key step: the field starts empty, shows the suggestion as placeholder and needs 20 characters.
  await cell(page, 'finra2165_hold_expiry').click()
  await expect(reason(page, 'Place hold')).toHaveValue('')
  await expect(reason(page, 'Place hold')).toHaveAttribute('placeholder', /\$185,000.*Crestline Advisory LLC.*18\.5×/)
  await expect(act(page, 'Place hold')).toBeDisabled()
  await reason(page, 'Place hold').fill('Too short.')
  await expect(page.locator('.desk-count')).toHaveText('10/20')
  await expect(act(page, 'Place hold')).toBeDisabled()
  await reason(page, 'Place hold').fill('New Wyoming LLC payee, contact details changed this week; nephew pushing.')
  await expect(act(page, 'Place hold')).toBeEnabled()
  await act(page, 'Place hold').click()
  await expect(deskState(page)).toHaveText('HOLD_ACTIVE_INIT')
  await expect(cell(page, 'finra2165_hold_expiry')).toContainText('Mon Jan 11')

  // +10 from the suggestion; the CA delay extension is an agency request (routine, pre-filled)
  await cell(page, 'ext-internal').click()
  await page.getByTestId('use-suggestion-+10 bd').click()
  await act(page, '+10 bd').click()
  await cell(page, 'ext-ca').click()
  await expect(reason(page, 'Log agency extension request')).not.toHaveValue('')
  await act(page, 'Log agency extension request').click()
  await expect(deskState(page)).toHaveText('HOLD_EXT_INTERNAL')

  await scrubTo(page, 16)
  await expect(page.getByTestId('flow-controls')).toContainText('Day 16 · Tue Jan 12, 2027')
  await expect(deskState(page)).toHaveText('HOLD_EXT_INTERNAL')
  await expect(cell(page, 'finra2165_hold_expiry')).toContainText('Tue Jan 26')
  await expect(cell(page, 'ca15630_2_delay_expiry')).toContainText('Tue Jan 26')
  await expect(cell(page, 'ext-agency')).toHaveAttribute('data-state', 'DUE')

  // +30: start from the suggestion, then edit it
  await cell(page, 'ext-agency').click()
  await page.getByTestId('use-suggestion-Log APS/DFPI +30 bd').click()
  await reason(page, 'Log APS/DFPI +30 bd').press('End')
  await reason(page, 'Log APS/DFPI +30 bd').pressSequentially(' APS case ref SYN-0042.')
  await act(page, 'Log APS/DFPI +30 bd').click()
  await expect(deskState(page)).toHaveText('HOLD_EXT_AGENCY')
  await expect(cell(page, 'finra2165_hold_expiry')).toContainText('Wed Mar 10')
  await expect(page.getByTestId('telemetry')).toContainText('Mon Dec 21, 2026 · 1:00 PM PT')
  await shot(page, info, 'c01-day16')

  await scrubTo(page, 26)
  await expect(deskState(page)).toHaveText('EXPIRED_LOCKED')
  await expect(cell(page, 'ca15630_2_delay_expiry')).toHaveAttribute('data-state', 'BLOCKED')
  await expect(cell(page, 'ca15630_2_delay_expiry')).toContainText('expired Tue Jan 26')
  await expect(cell(page, 'finra2165_hold_expiry')).toHaveAttribute('data-state', 'DUE')
  await shot(page, info, 'c01-day26')

  await scrubTo(page, 56)
  await expect(cell(page, 'finra2165_hold_expiry')).toHaveAttribute('data-state', 'BLOCKED')
  await expect(cell(page, 'finra2165_hold_expiry')).toContainText('expired Wed Mar 10')

  // the ledger records where each reason came from
  const tags = page.locator('[data-testid^="ledger-tag-"]')
  await expect(tags.filter({ hasText: 'TYPED' })).toHaveCount(1)
  await expect(tags.filter({ hasText: 'SUGGESTED' }).first()).toBeVisible()
  await expect(tags.filter({ hasText: 'EDITED' }).first()).toBeVisible()
  await shot(page, info, 'c01-day56')
})

test('C04 Offline: signal cell blocked, Approve disabled with its reason', async ({ page }, info) => {
  await page.keyboard.press('4')
  await signalSettled(page)
  await page.keyboard.press('s') // CLEAN -> OFFLINE
  await expect(page.getByTestId('adapter-OFFLINE').locator('input')).toBeChecked()
  await signalSettled(page)
  await expect(cell(page, 'signal')).toHaveAttribute('data-state', 'BLOCKED')
  await expect(cell(page, 'signal')).toContainText('Identity check offline')
  await cell(page, 'gate-escrow_callback').click()
  await act(page, 'Log Callback').click()
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await cell(page, 'approve').click()
  await reason(page, 'Approve').fill('Escrow callback verified with the title officer.')
  await expect(act(page, 'Approve')).toBeDisabled()
  await expect(page.getByTestId('detail-bar').locator('.desk-deny')).toContainText(/SIGNAL|signal/)
  await expect(deskState(page)).toHaveText('MANUAL_HOLD_PENDING')
  await shot(page, info, 'c04-offline')
})

test('C04 clears with a typed reason and stays cleared after switching away and back', async ({ page }, info) => {
  await loadCase(page, 'C04')
  await cell(page, 'gate-escrow_callback').click()
  await act(page, 'Log Callback').click()
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await cell(page, 'approve').click()
  await reason(page, 'Approve').fill('Callback ok')
  await expect(page.locator('.desk-count')).toHaveText('11/20')
  await expect(act(page, 'Approve')).toBeDisabled()
  await reason(page, 'Approve').fill('Escrow callback verified with the title officer; closing documented in Nov.')
  await act(page, 'Approve').click()
  await expect(deskState(page)).toHaveText('CLEARED_APPROVED')
  await expect(page.getByTestId('conveyor-block-C04')).toHaveAttribute('data-side', 'cleared')
  await expect(page.locator('[data-testid^="ledger-tag-"]').filter({ hasText: 'TYPED' })).toHaveCount(1)
  await page.keyboard.press('1')
  await signalSettled(page)
  await page.keyboard.press('4')
  await expect(deskState(page)).toHaveText('CLEARED_APPROVED')
  await shot(page, info, 'c04-cleared')
})

test('ledger: tamper breaks the chain, Restore heals it', async ({ page }, info) => {
  const verdict = page.getByTestId('chain-verdict')
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('v')
  await expect(verdict).toHaveAttribute('data-ok', 'true')
  await expect(page.getByTestId('btn-restore')).toBeDisabled()
  await page.getByTestId('btn-tamper').click()
  await expect(verdict).toHaveAttribute('data-ok', 'false')
  await expect(page.getByTestId('telemetry')).toContainText(/BROKEN @ seq \d+/)
  await expect(cell(page, 'chain')).toHaveAttribute('data-state', 'BLOCKED')
  await shot(page, info, 'tamper')
  await page.getByTestId('btn-restore').click()
  await expect(verdict).toHaveAttribute('data-ok', 'true')
  await expect(page.getByTestId('telemetry')).toContainText('VALID')
  await expect(cell(page, 'chain')).toHaveAttribute('data-state', 'CLEARED')
  await expect(page.getByTestId('btn-restore')).toBeDisabled()
})

test('export packet: print, JSON and CSV carry the reason source; Escape closes', async ({ page }, info) => {
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await cell(page, 'finra2165_hold_expiry').click()
  await reason(page, 'Place hold').fill('Holding: new LLC payee and fresh contact changes before a $185k wire.')
  await act(page, 'Place hold').click()
  await expect(page.locator('[data-testid^="ledger-row-"][data-action="PLACE_HOLD"]')).toHaveCount(1)
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('e')
  await expect(page.getByTestId('exam-packet')).toBeVisible()
  await expect(page.getByTestId('packet-print')).toBeVisible()
  const { readFile } = await import('node:fs/promises')
  const [dj] = await Promise.all([page.waitForEvent('download'), page.getByTestId('packet-download-json').click()])
  const json = await readFile((await dj.path())!, 'utf8')
  const packet = JSON.parse(json)
  expect(packet.ledger_summary.root_sha256).toMatch(/^[0-9a-f]{64}$/)
  expect(packet.approvals.find((a: { action: string }) => a.action === 'PLACE_HOLD')).toMatchObject({ rationale_source: 'TYPED' })
  const [dc] = await Promise.all([page.waitForEvent('download'), page.getByTestId('packet-download-csv').click()])
  const csv = await readFile((await dc.path())!, 'utf8')
  expect(csv.split(/\r?\n/)[0]).toContain('detail_json')
  expect(csv).toMatch(/rationale_source""?:""?TYPED/)
  await shot(page, info, 'export')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('exam-packet')).toHaveCount(0)
})

test('R resets the case: ledger back to its 2 opening entries, clock at Day 0', async ({ page }) => {
  const rows = page.locator('[data-testid^="ledger-row-"]')
  await expect(rows).toHaveCount(2)
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await cell(page, 'finra2165_hold_expiry').click()
  await reason(page, 'Place hold').fill('New Wyoming LLC payee, contact details changed this week; nephew pushing.')
  await act(page, 'Place hold').click()
  await scrubTo(page, 16)
  await expect(rows).toHaveCount(3)
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('r')
  await expect(page.getByTestId('sim-day')).toHaveText('Day 0')
  await signalSettled(page)
  await expect(deskState(page)).toHaveText('MANUAL_HOLD_PENDING')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toHaveAttribute('data-action', 'CASE_OPENED')
  await expect(rows.nth(1)).toHaveAttribute('data-action', 'SIGNAL_RECEIVED')
  await expect(page.getByTestId('ledger-pending')).toContainText(/Next entry links to [0-9a-f]{8}/i)
})

test('drafts: Download saves the draft text locally', async ({ page }) => {
  const { readFile } = await import('node:fs/promises')
  await page.getByTestId('dock-tab-drafts').click()
  await expect(page.getByText('Copy or download only · nothing is sent')).toBeVisible()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('draft-download').click()])
  expect(d.suggestedFilename()).toBe('C01-client_hold_notice.txt')
  expect(await readFile((await d.path())!, 'utf8')).toContain('HUMAN REVIEW REQUIRED BEFORE SENDING')
})

test('flow: renders as webgl or svg; clicking a link selects it', async ({ page }) => {
  const panel = page.getByTestId('flow-panel')
  await expect(panel).toHaveAttribute('data-renderer', /^(webgl|svg)$/)
  const link = page.locator('[data-testid^="flow-link-"]').first()
  await link.click()
  await expect(link).toHaveAttribute('aria-pressed', 'true')
})
