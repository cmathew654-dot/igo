import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { OUT, loadRow, openLinear, scrubTo, watch } from './helpers'

let w: ReturnType<typeof watch>
test.beforeEach(async ({ page }) => {
  w = watch(page)
  await openLinear(page)
  await expect(page.getByTestId('chip-signal')).not.toHaveText('Signal pending')
})
test.afterEach(() => {
  expect(w.errors, 'console + page errors').toEqual([])
  expect(w.external, 'external requests').toEqual([])
})

const ledgerRows = (page: import('@playwright/test').Page) => page.locator('[data-testid^="ledger-row-"]')

test('linear is the default: calm Overview with the verdict and chip row, no cockpit clutter', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'linear')
  await expect(page.getByTestId('tab-overview')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('verdict')).toHaveText('Hold $185,000 wire pending review.')
  await expect(page.getByTestId('chip-aggregate')).toHaveText('Prior 5-bd: $0 · +$185K req')
  await expect(page.getByTestId('chip-ledger')).toHaveText('Ledger Valid')
  for (const sel of ['[data-testid^="conveyor-block-"]', '[data-testid="ax-treemap"]', '[data-testid="ax-outflow"]', '.desk-matrix', '[data-testid="flow-panel"]', '[data-testid="header"]'])
    await expect(page.locator(sel), sel).toHaveCount(0)
})

test('M toggles to Cockpit and back without losing the ledger, the scrub day or the case', async ({ page }, info) => {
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
  await expect(page.getByTestId('chip-ledger')).toContainText('BROKEN')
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
  await expect(page.locator('.desk-matrix')).toBeVisible()

  await page.keyboard.press('Control+k')
  await expect(page.getByTestId('palette')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('palette')).toHaveCount(0)

  // R resets in linear too: the scrubbed clock returns to Day 0
  await page.getByTestId('tab-flow').click()
  await scrubTo(page, 16)
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('r')
  await expect(page.getByTestId('sim-day')).toHaveText('Day 0')
})
