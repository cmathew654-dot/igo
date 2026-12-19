import { expect, test } from '@playwright/test'
import { expectDenial, loadCase, open, scrubTo, setRegime, setRole, shot, showPanel, signalSettled } from './helpers'

// Truth below is hand-computed on the NYSE calendar, not read back from the app.
// Request Wed Dec 16, 2026 2:10 PM PT is after the 1:00 PM PT cutoff, so Day 0 = Thu Dec 17, 2026.
// Holidays crossed: Fri Dec 25, Fri Jan 1, Mon Jan 18 (MLK), Mon Feb 15 (Presidents' Day).
const DAY0 = 'Thu Dec 17, 2026'
const D2 = 'Mon Dec 21, 2026'
const D15 = 'Mon Jan 11, 2027'
const D25 = 'Tue Jan 26, 2027'
const D30 = 'Tue Feb 2, 2027'
const D55 = 'Wed Mar 10, 2027'

test.beforeEach(async ({ page }) => {
  await open(page)
  await signalSettled(page)
})

test('Case 01 clocks: Day 0, hold, +10, dual binding, BD-only, +30', async ({ page }, info) => {
  await expect(page.getByText('Wed Dec 16, 2026 · 2:10 PM PT').first()).toBeAttached()
  await expect(page.getByText(`Day 0 = ${DAY0}`)).toBeVisible()

  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await page.getByTestId('btn-place-hold').click()
  await expect(page.getByTestId('btn-place-hold')).toContainText('Placed Day 0')

  const expiry = page.getByTestId('obl-finra2165_hold_expiry')
  await expect(expiry).toContainText(D15)
  await expect(expiry).toContainText('Day 15')
  await expect(page.getByTestId('obl-finra2165_notify_parties')).toContainText(D2)
  await expect(page.getByTestId('obl-finra2165_notify_parties')).toContainText('Day 2')

  await page.getByTestId('btn-extend-10').click()
  await expect(page.getByTestId('denial')).toHaveCount(0)
  await expect(expiry).toContainText(D25)
  await expect(expiry).toContainText('Day 25')

  // Dual: the CA delay (Day 15) is the earlier clock and binds.
  await expect(page.getByTestId('rail-ca')).toHaveAttribute('data-binding', 'true')
  await expect(page.getByTestId('rail-ca')).toContainText(`Ends ${D15} · Day 15`)
  await expect(page.getByTestId('rail-finra')).toHaveAttribute('data-binding', 'false')
  await expect(page.getByTestId('binding-note')).toContainText(D15)
  await expect(page.getByTestId('binding-note')).toContainText('the earlier clock binds')
  // Meet the short notice/report duties so only the two expiries remain open; the pill must name the CA one.
  for (const b of ['btn-notify-parties', 'btn-notify-tc', 'btn-notify-agencies', 'btn-written-report']) await page.getByTestId(b).click()
  await expect(page.getByTestId('next-deadline')).toContainText(`${D15} · Day 15`)

  await setRegime(page, 'BROKER_DEALER_FINRA')
  await expect(page.getByTestId('rail-ca')).toHaveCount(0)
  await expect(page.getByTestId('rail-finra')).toHaveAttribute('data-binding', 'true')
  await expect(page.getByTestId('next-deadline')).toContainText(`${D25} · Day 25`)

  await page.getByTestId('btn-agency-30').click()
  await expect(page.getByTestId('denial')).toHaveCount(0)
  await expect(expiry).toContainText(D55)
  await expect(expiry).toContainText('Day 55')
  await expect(page.getByTestId('next-deadline')).toContainText(`${D55} · Day 55`)

  await scrubTo(page, 30)
  await expect(page.getByTestId('scrubber')).toHaveAttribute('aria-valuetext', `Day 30, ${D30}`)
  await expect(page.getByTestId('posture')).toHaveAttribute('data-posture', 'HOLD')
  await shot(page, info, 'c01-hold-bd-finra-day30')
})

test.describe('guards', () => {
  test('(a) Ops Analyst cannot place a hold', async ({ page }) => {
    await page.getByTestId('btn-place-hold').click()
    await expectDenial(page, 'ROLE_NOT_AUTHORIZED')
  })

  test('(b) +30 before +10 is refused', async ({ page }) => {
    await setRole(page, 'REGISTERED_PRINCIPAL_24')
    await page.getByTestId('btn-place-hold').click()
    await page.getByTestId('btn-agency-30').click()
    await expectDenial(page, 'EXTENSION_SEQUENCE_INVALID')
  })

  test('(c) RIA · CA has no FINRA extension controls in the DOM', async ({ page }) => {
    await setRegime(page, 'STANDALONE_RIA_CA')
    await expect(page.getByTestId('btn-place-hold')).toBeVisible()
    await expect(page.getByTestId('btn-extend-10')).toHaveCount(0)
    await expect(page.getByTestId('btn-agency-30')).toHaveCount(0)
  })

  test('(d) TC suppression needs a 20-character rationale', async ({ page }) => {
    await setRole(page, 'REGISTERED_PRINCIPAL_24')
    await page.getByTestId('tc-toggle').click()
    const short = 'Sister is suspected' // 19 characters
    expect(short.length).toBe(19)
    await page.getByTestId('tc-rationale').fill(short)
    const submit = page.getByTestId('tc-submit')
    if (await submit.isEnabled()) {
      await submit.click()
      await expectDenial(page, 'RATIONALE_TOO_SHORT')
    }
    await expect(page.getByTestId('tc-status')).toHaveText('Notice pending')
    await page.getByTestId('tc-rationale').fill(`${short}.`)
    await submit.click()
    await expect(page.getByTestId('tc-suppressed')).toBeVisible()
    await expect(page.getByTestId('tc-status')).toHaveText('Notice suppressed')
  })

  test('(e) past the binding expiry without CCO escalation: expired-locked, release blocked; (f) CCO escalates', async ({ page }) => {
    await setRole(page, 'REGISTERED_PRINCIPAL_24')
    await page.getByTestId('btn-place-hold').click()
    await scrubTo(page, 16) // binding expiry is Day 15
    await expect(page.getByTestId('obl-finra2165_hold_expiry')).toHaveAttribute('data-status', 'EXPIRED_LOCKED')
    await expect(page.getByTestId('obl-finra2165_hold_expiry')).toContainText('CCO escalation required')
    await expect(page.getByTestId('release-button')).toBeDisabled()
    await expect(page.getByTestId('blockers')).toContainText('HOLD_EXPIRED_LOCKED')

    await page.getByTestId('btn-cco-escalate').click()
    await expectDenial(page, 'ROLE_NOT_AUTHORIZED') // a principal is not the CCO

    await setRole(page, 'CCO_COMPLIANCE')
    await page.getByTestId('btn-cco-escalate').click()
    await expect(page.getByTestId('denial')).toHaveCount(0)
    await expect(page.getByTestId('btn-cco-escalate')).toContainText('Escalated Day 16')
    await expect(page.getByTestId('obl-finra2165_hold_expiry')).not.toHaveAttribute('data-status', 'EXPIRED_LOCKED')
    await expect(page.getByTestId('blockers')).not.toContainText('HOLD_EXPIRED_LOCKED')
  })
})

test('Case 03: FINRA 2165 ruled out at age 54, no 2165 clock', async ({ page }) => {
  await loadCase(page, 'C03')
  const rule = page.getByTestId('rule-FINRA_2165')
  await expect(rule).toHaveAttribute('data-applies', 'false')
  await expect(rule.locator('.rule-reason')).toContainText('54')
  await expect(page.getByTestId('obl-finra2165_hold_expiry')).toHaveCount(0)
  await expect(page.getByTestId('rail-finra')).toHaveCount(0)
  await expect(page.getByTestId('next-deadline')).toContainText('No statutory clock running')
})

test('Case 04 fast path clears in under 45 s', async ({ page }, info) => {
  const t0 = Date.now()
  await page.goto('/?intro=0')
  await expect(page.getByTestId('posture')).toBeVisible()
  await page.keyboard.press('4')
  await expect(page.getByTestId('case-C04').locator('input')).toBeChecked()
  await signalSettled(page)
  await page.getByTestId('gate-escrow_callback').click()
  await page.getByTestId('gate-wire_instructions_match').click()
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await page.getByTestId('release-button').click()
  await expect(page.getByTestId('posture')).toHaveAttribute('data-posture', 'CLEARED')
  await expect(page.getByTestId('seal')).toBeVisible()
  await expect(page.getByTestId('seal')).toContainText(/in good order/i)
  const ms = Date.now() - t0
  console.log(`[timing] ${info.project.name} Case 04 fast path ${ms} ms`)
  info.annotations.push({ type: 'c04-ms', description: String(ms) })
  expect(ms).toBeLessThan(45_000)
  await shot(page, info, 'c04-cleared')
})

test('Case 04 Offline fails closed even with every gate cleared', async ({ page }) => {
  await page.keyboard.press('4')
  await expect(page.getByTestId('case-C04').locator('input')).toBeChecked()
  await signalSettled(page)
  await page.keyboard.press('s') // CLEAN -> OFFLINE in the Anomaly/Clean/Offline cycle
  await showPanel(page, 'audit')
  await expect(page.getByTestId('adapter-OFFLINE').locator('input')).toBeChecked()
  await expect(page.getByTestId('signal-unavailable')).toContainText('IDENTITY_SIGNAL_UNAVAILABLE — MANUAL_REVIEW_REQUIRED')
  await expect(page.getByTestId('signal-unavailable')).toBeVisible()
  await showPanel(page, 'decision')
  await page.getByTestId('gate-escrow_callback').click()
  await page.getByTestId('gate-wire_instructions_match').click()
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await expect(page.getByTestId('release-button')).toBeDisabled()
  await expect(page.getByTestId('blockers')).toContainText('IDENTITY_SIGNAL_UNAVAILABLE')
  await expect(page.getByTestId('posture')).toHaveAttribute('data-posture', 'HOLD')
})

test('Ledger: verify, tamper, reset, verify', async ({ page }, info) => {
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await page.getByTestId('btn-place-hold').click()
  await showPanel(page, 'audit')
  await page.keyboard.press('v')
  const verdict = page.getByTestId('chain-verdict')
  await expect(verdict).toHaveAttribute('data-ok', 'true')
  await expect(verdict).toContainText('Chain verified')

  const rows = page.locator('[data-testid^="ledger-row-"]')
  const before = await rows.allInnerTexts()
  await page.getByTestId('btn-tamper').click()
  await expect(verdict).toHaveAttribute('data-ok', 'false')
  // outside truth: the row whose recorded content actually changed is the broken one
  const after = await rows.allInnerTexts()
  const changed = after.map((t, i) => (t === before[i] ? -1 : i)).filter((i) => i >= 0)
  expect(changed).toHaveLength(1)
  const seq = Number((await verdict.textContent())!.match(/seq (\d+)/)![1])
  expect(seq).toBe(changed[0])
  await expect(page.getByTestId(`ledger-row-${seq}`)).toHaveAttribute('data-broken', 'true')
  await expect(page.locator('[data-testid^="ledger-row-"][data-broken="true"]')).toHaveCount(1)
  await expect(page.getByTestId('posture')).toHaveAttribute('data-posture', 'HOLD')
  await showPanel(page, 'decision')
  await expect(page.getByTestId('release-button')).toBeDisabled()
  await expect(page.getByTestId('blockers')).toContainText('TAMPER_DETECTED')
  await shot(page, info, 'tamper-failure')

  await page.keyboard.press('r')
  await expect(page.getByTestId('btn-place-hold')).toContainText('Principal or CCO')
  await expect(page.getByTestId('blockers')).not.toContainText('TAMPER_DETECTED')
  await showPanel(page, 'audit')
  // reset reopens the case and re-requests the signal: wait for both re-sealed rows so V verifies a real chain
  await expect(rows).toHaveCount(2)
  await expect(page.getByTestId('ledger-row-1')).toContainText('SIGNAL_RECEIVED')
  await page.keyboard.press('v')
  await expect(verdict).toHaveAttribute('data-ok', 'true')
  await expect(verdict).toContainText('Chain verified · 2 entries')
})

test('Exam packet: JSON + CSV downloads, Esc closes', async ({ page }) => {
  await setRole(page, 'REGISTERED_PRINCIPAL_24')
  await page.getByTestId('btn-place-hold').click()
  const rows = page.locator('[data-testid^="ledger-row-"]')
  await expect(rows.filter({ hasText: 'PLACE_HOLD' })).toHaveCount(1) // the chain seals async; wait for the last action
  const entries = await rows.count()
  expect(entries).toBeGreaterThan(1)

  await page.keyboard.press('e')
  await expect(page.getByTestId('exam-packet')).toBeVisible()
  await expect(page.getByTestId('packet-download-json')).toBeEnabled()

  const [dj] = await Promise.all([page.waitForEvent('download'), page.getByTestId('packet-download-json').click()])
  const { readFile } = await import('node:fs/promises')
  const json = JSON.parse(await readFile((await dj.path())!, 'utf8'))
  expect(json.ledger_summary.root_sha256).toMatch(/^[0-9a-f]{64}$/)

  const [dc] = await Promise.all([page.waitForEvent('download'), page.getByTestId('packet-download-csv').click()])
  const csv = await readFile((await dc.path())!, 'utf8')
  const lines = csv.split(/\r?\n/).filter(Boolean)
  expect(lines[0].split(',')[0]).toBe('seq')
  expect(lines[0]).toContain('at_pt')
  expect(lines.length - 1).toBe(entries)
  for (const l of lines.slice(1)) {
    expect(l).toMatch(/^\d+,"?\w{3} \w{3} \d{1,2}, \d{4} · \d{1,2}:\d{2} [AP]M PT"?,/)
    expect(l).not.toMatch(/\d{2}(\.\d+)?Z\b|\d{4}-\d{2}-\d{2}T\d{2}/)
  }

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('exam-packet')).toHaveCount(0)
})
