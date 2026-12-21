import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { OUT, loadRow, openLinear, watch } from './helpers'

const RAW_TIME = /\d{1,2}:\d{2}(:\d{2})?(\.\d+)?Z\b|\bUTC\b|\d{4}-\d{2}-\d{2}T\d{2}/
// split so the repo itself never contains either banned word
const BANNED = new RegExp(['gu' + 'ts', 'senti' + 'fi'].join('|'), 'i')
const FOOTER = 'Interactive demo · sample data only · nothing leaves your browser.'

async function textChecks(page: Page, where: string) {
  const text = await page.evaluate(() => document.body.innerText)
  expect(text.match(RAW_TIME)?.[0] ?? null, `raw UTC/ISO time in ${where}`).toBeNull()
  expect(text.match(BANNED)?.[0] ?? null, `banned word in ${where}`).toBeNull()
  expect(text.match(/\bsynthetic\b/i)?.[0] ?? null, `repeated "synthetic" label in ${where}`).toBeNull()
  const loadedMono = await page.evaluate(() => [...document.fonts].some((f) => /jetbrains/i.test(f.family) && f.status === 'loaded'))
  expect(loadedMono, `JetBrains Mono loaded in ${where}`).toBe(false)
}

/** WCAG 2.x contrast of every visible text node against its composited background. */
function contrastAudit() {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const rgba = (c: string): [number, number, number, number] => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    const d = ctx.getImageData(0, 0, 1, 1).data
    const a = d[3] / 255
    return a === 0 ? [0, 0, 0, 0] : [d[0] / a, d[1] / a, d[2] / a, a]
  }
  const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1)
  const lum = (c: number[]) => {
    const [r, g, b] = c.slice(0, 3).map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const bgOf = (el: Element | null) => {
    const layers: number[][] = []
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor)
      if (c[3] > 0) layers.push(c)
      if (c[3] >= 1) break
    }
    let base = [255, 255, 255, 1]
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base)
    return base
  }
  const opacityOf = (el: Element) => {
    let o = 1
    for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity)
    return o
  }
  const seen = new Set<Element>()
  const results: Array<{ ratio: number; need: number; text: string; sel: string; fg: string; bg: string }> = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || seen.has(el) || !n.textContent?.trim()) continue
    seen.add(el)
    if (el.closest('[aria-hidden="true"], :disabled, [aria-disabled="true"], script, style')) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const r = range.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    const cs = getComputedStyle(el)
    if (cs.visibility !== 'visible') continue
    const op = opacityOf(el)
    if (op === 0) continue
    const bg = bgOf(el)
    const c = rgba(cs.color)
    const fg = over([c[0], c[1], c[2], c[3] * op], bg)
    const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a)
    const ratio = (l1 + 0.05) / (l2 + 0.05)
    const px = parseFloat(cs.fontSize)
    const large = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 600)
    const id = el.closest('[data-testid]')?.getAttribute('data-testid')
    results.push({
      ratio: Math.round(ratio * 100) / 100,
      need: large ? 3 : 4.5,
      text: n.textContent.trim().slice(0, 40),
      sel: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}${id ? ` [${id}]` : ''}`,
      fg: fg.slice(0, 3).map(Math.round).join(','),
      bg: bg.slice(0, 3).map(Math.round).join(','),
    })
  }
  return results.sort((a, b) => a.ratio / a.need - b.ratio / b.need)
}

/** Overflow, text and WCAG AA contrast checks on Dashboard + all case tabs, every viewport. */
test.describe('linear hygiene', () => {
  test('dashboard: no overflow, PT-only text, WCAG AA contrast', async ({ page }, info) => {
    const w = watch(page)
    await openLinear(page)
    await expect(page.getByTestId('dashboard')).toBeVisible()
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
    expect(sw, 'horizontal overflow (dashboard)').toBe(iw)
    await textChecks(page, 'dashboard')
    await expect(page.getByTestId('truth-chip')).toHaveText(FOOTER)
    let all: Awaited<ReturnType<typeof contrastAudit>> = []
    await expect
      .poll(
        async () => {
          all = await page.evaluate(contrastAudit)
          return all.filter((r) => r.ratio < r.need).slice(0, 10)
        },
        { timeout: 3000, message: 'text nodes below WCAG AA (worst first)' },
      )
      .toEqual([])
    console.log(`[contrast] ${info.project.name} dashboard checked=${all.length} worst=${JSON.stringify(all[0])}`)
    expect(w.errors).toEqual([])
    expect(w.external).toEqual([])
  })

  for (const tab of ['overview', 'activity', 'signals', 'rules'] as const) {
    test(`linear ${tab}: no overflow, PT-only text, every visible text node meets WCAG AA`, async ({ page }, info) => {
      const w = watch(page)
      await openLinear(page)
      await loadRow(page, 'C01')
      await page.getByTestId(`tab-${tab}`).click()
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-selected', 'true')
      const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
      expect(sw, `horizontal overflow (linear ${tab})`).toBe(iw)
      await textChecks(page, `linear/${tab}`)
      await expect(page.getByTestId('truth-chip')).toHaveText(FOOTER)
      let all: Awaited<ReturnType<typeof contrastAudit>> = []
      await expect
        .poll(
          async () => {
            all = await page.evaluate(contrastAudit)
            return all.filter((r) => r.ratio < r.need).slice(0, 10)
          },
          { timeout: 3000, message: 'text nodes below WCAG AA (worst first)' },
        )
        .toEqual([])
      console.log(`[contrast] ${info.project.name} linear-${tab} checked=${all.length} worst=${JSON.stringify(all[0])}`)
      mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: `${OUT}/e2e-${info.project.name}-linear-${tab}.png` })
      if (tab === 'overview') {
        const menu = (await page.getByTestId('rail-queue').isVisible()) ? page.getByTestId('rail-queue') : page.locator('.lin-crumb-menu')
        if (await menu.isVisible()) {
          await menu.click()
          await expect(page.getByTestId('case-row-C01')).toBeVisible()
          await page.waitForTimeout(400)
          await page.screenshot({ path: `${OUT}/e2e-${info.project.name}-linear-drawer.png` })
        }
      }
      expect(w.errors).toEqual([])
      expect(w.external).toEqual([])
    })
  }

  test('raw JSON and Exam packet omit synthetic, latency, and mock labels', async ({ page }) => {
    const w = watch(page)
    await openLinear(page)
    await loadRow(page, 'C01')
    await page.getByTestId('tab-signals').click()
    await page.locator('.lin-raw summary').click()
    const rawText = await page.getByTestId('signal-json').innerText()
    expect(rawText).not.toMatch(/synthetic|latency|mock/i)

    await page.getByTestId('btn-export').click()
    await expect(page.getByTestId('packet-body')).toBeVisible()
    const pktText = await page.getByTestId('exam-packet').innerText()
    expect(pktText).not.toMatch(/synthetic|mock/i)
    await page.keyboard.press('Escape')
    expect(w.errors).toEqual([])
    expect(w.external).toEqual([])
  })
})
