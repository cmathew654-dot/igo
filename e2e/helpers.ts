import { expect, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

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
  await page.goto('/?intro=0&mode=cockpit')
  await expect(page.getByTestId('header')).toBeVisible()
  await expect(page.getByTestId('intro')).toHaveCount(0)
}

/** The default linear workbench (no mode param). */
export async function openLinear(page: Page) {
  await page.goto('/?intro=0')
  await expect(page.getByTestId('linear-shell')).toBeVisible()
  await expect(page.getByTestId('intro')).toHaveCount(0)
}

/** Linear: pick a case from the sidebar (opening the drawer first below 1024 px) and wait for its signal. */
export async function loadRow(page: Page, id: (typeof CASES)[number]) {
  const row = page.getByTestId(`case-row-${id}`)
  if (!(await row.isVisible())) {
    const opener = (await page.getByTestId('rail-queue').isVisible()) ? page.getByTestId('rail-queue') : page.locator('.lin-crumb-menu')
    await opener.click()
  }
  await row.click()
  await expect(row).toHaveAttribute('aria-current', 'true')
  const check = page.getByTestId('check-signal')
  if (await check.count()) await expect(check).not.toHaveAttribute('data-state', 'DUE')
}

/** Waits for the mock identity signal to land (the app re-requests on case load / adapter switch). */
export async function signalSettled(page: Page) {
  await expect(page.getByTestId('cell-signal')).not.toHaveAttribute('data-state', 'DUE')
}

export async function loadCase(page: Page, id: (typeof CASES)[number]) {
  await page.getByTestId(`conveyor-block-${id}`).click()
  await expect(page.getByTestId(`conveyor-block-${id}`)).toHaveAttribute('aria-pressed', 'true')
  await signalSettled(page)
}

export const setRole = (page: Page, r: 'OPS_ANALYST' | 'REGISTERED_PRINCIPAL_24' | 'CCO_COMPLIANCE') => page.getByTestId(`role-${r}`).click()
export const setRegime = (page: Page, r: 'DUAL_REG_BD_CA' | 'BROKER_DEALER_FINRA' | 'STANDALONE_RIA_CA') => page.getByTestId(`regime-${r}`).click()

export async function scrubTo(page: Page, bd: number) {
  const fold = page.getByTestId('demo-date-fold')
  if ((await fold.count()) && (await fold.getAttribute('open')) === null) {
    await fold.locator('summary').click()
  }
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
  // the desktop flow is sticky: a full-page capture taken mid-scroll would freeze it at the scrolled offset
  mkdirSync(OUT, { recursive: true })
  await page.evaluate(() => window.scrollTo(0, 0))
  const path = `${OUT}/e2e-${info.project.name}-${state}.png`
  const full = await page.screenshot({ fullPage: true })
  // The full-page capture resizes the page for a moment and drops the flow's WebGL layer at random (arcs and dots
  // blank in 3-6 of 12-24 desktop shots; two rAFs, preserveDrawingBuffer and a pinned still did not cure it), while
  // viewport captures were 12/12. So when the flow panel sits inside the viewport, paste a viewport capture of it in.
  const flow = page.getByTestId('flow-panel')
  const box = (await flow.count()) ? await flow.boundingBox() : null // linear tabs mount no flow panel
  const vh = page.viewportSize()!.height
  if (!box || box.y < 0 || box.y + box.height > vh) return void writeFileSync(path, full)
  const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) }
  const panel = await page.screenshot({ clip })
  const out = await page.evaluate(
    async ([a, b, c]) => {
      const load = async (s: string) => {
        const i = new Image()
        i.src = `data:image/png;base64,${s}`
        await i.decode()
        return i
      }
      const [base, patch] = await Promise.all([load(a), load(b)])
      const cv = Object.assign(document.createElement('canvas'), { width: base.width, height: base.height })
      const x = cv.getContext('2d')!
      x.drawImage(base, 0, 0)
      x.drawImage(patch, c.x, c.y)
      return cv.toDataURL('image/png').split(',')[1]
    },
    [full.toString('base64'), panel.toString('base64'), clip] as const,
  )
  writeFileSync(path, Buffer.from(out, 'base64'))
}
