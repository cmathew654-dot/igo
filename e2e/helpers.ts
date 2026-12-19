import { expect, type Page, type TestInfo } from '@playwright/test'

export const CASES = ['C01', 'C02', 'C03', 'C04'] as const
export const OUT = 'qa/out'

/** Collects console errors, page errors and any request that leaves localhost. */
export function watch(page: Page) {
  const errors: string[] = []
  const external: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('request', (r) => {
    const u = r.url()
    if (!/^https?:\/\/localhost:4317\//.test(u) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u)
  })
  return { errors, external }
}

export async function open(page: Page) {
  await page.goto('/?intro=0')
  await expect(page.getByTestId('posture')).toBeVisible()
  await expect(page.getByTestId('intro')).toHaveCount(0)
}

/** Waits for the mock identity signal to land (the app re-requests on case load / adapter switch). */
export async function signalSettled(page: Page) {
  await expect(page.getByTestId('signal-requesting')).toHaveCount(0)
}

export async function loadCase(page: Page, id: (typeof CASES)[number]) {
  await page.getByTestId(`case-${id}`).click()
  await expect(page.getByTestId(`case-${id}`).locator('input')).toBeChecked()
  await signalSettled(page)
}

/** Below 1200px the two columns sit behind tabs (tablet); phone and desktop show both. */
export async function showPanel(page: Page, panel: 'decision' | 'audit') {
  const tab = page.getByTestId(`panel-tab-${panel}`)
  if (await tab.isVisible()) await tab.click()
}

export const setRole = (page: Page, r: 'OPS_ANALYST' | 'REGISTERED_PRINCIPAL_24' | 'CCO_COMPLIANCE') => page.getByTestId(`role-${r}`).click()
export const setRegime = (page: Page, r: 'DUAL_REG_BD_CA' | 'BROKER_DEALER_FINRA' | 'STANDALONE_RIA_CA') => page.getByTestId(`regime-${r}`).click()

export async function scrubTo(page: Page, bd: number) {
  // Playwright cannot fill a range input; set it the way a drag does (native setter + input event, which React listens to).
  await page.getByTestId('scrubber').evaluate((el: HTMLInputElement, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, bd)
  await expect(page.getByTestId('sim-day')).toHaveText(`Day ${bd}`)
}

/** The denial bar shows the reason code lower-cased with spaces ("role not authorized"). */
export async function expectDenial(page: Page, code: string) {
  const bar = page.getByTestId('denial')
  await expect(bar).toBeVisible()
  await expect(bar).toBeInViewport()
  await expect(bar.locator('.denial-code')).toHaveText(code.replace(/_/g, ' ').toLowerCase())
}

export async function shot(page: Page, info: TestInfo, state: string) {
  await page.screenshot({ path: `${OUT}/e2e-${info.project.name}-${state}.png`, fullPage: true })
}
