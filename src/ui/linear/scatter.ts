import type { AdapterMode, CaseFixture, CaseState } from '../../types'

export interface ScatterPoint {
  daysAgo: number
  usd: number
  account?: string
  rail?: 'Wire' | 'ACH'
  payee?: string
}
export interface ScatterData {
  medianUsd: number | null // the fixture's trailing 12-month median, or null when none is on file
  thresholdUsd: number | null // callback threshold, shown when structuring simulation is on
  baseline: ScatterPoint[] // SYNTHETIC: seeded from the fixture median, empty when there is none
  splits: ScatterPoint[] // simulated cross-account structuring transfers, only while the switch is on
  active: ScatterPoint
  activeFill: string
  note: string | null // the honest no-median line, from fixture text only
}

export const ACTIVE_FILL: Record<AdapterMode, string> = { ANOMALY: '#eb5757', CLEAN: '#27a644', OFFLINE: '#f0bf00' }
export const BASELINE_N = 23 // ~2 a month; odd, so one point is the median itself
const FIRST_DAY = 7 // clear of the split wires at 1..window_bd

/** mulberry32 over an FNV-1a hash of the seed string: same case, same points, every load. */
export function seeded(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 23 disbursements over 12 months: 11 below the median (down to ~0.35×), the median, 11 above (up to ~2.4×), $50 rounding. */
export function syntheticBaseline(id: string, median: number): ScatterPoint[] {
  const rnd = seeded(id)
  const half = (BASELINE_N - 1) / 2
  const amounts = [median]
  for (let i = 0; i < half; i++) {
    amounts.push(Math.max(50, Math.round((median * (0.35 + 0.6 * rnd())) / 50) * 50))
    amounts.push(Math.round((median * (1.05 + 1.35 * rnd())) / 50) * 50)
  }
  const span = (365 - FIRST_DAY) / BASELINE_N
  return amounts
    .map((usd, i) => ({ usd, k: rnd(), i }))
    .sort((a, b) => a.k - b.k) // shuffle the amounts across the year
    .map(({ usd }, n) => ({ usd, daysAgo: Math.round(FIRST_DAY + span * (n + rnd())) }))
}

export function scatterData(f: CaseFixture, s: CaseState): ScatterData {
  const median = f.event.trailing_12mo_median_disbursement_usd
  const st = f.structuring
  const splits =
    st && s.structuring_on
      ? st.transfers.map((t) => ({
          usd: t.amount_usd,
          daysAgo: t.days_ago,
          account: t.account,
          rail: t.rail,
          payee: t.payee,
        }))
      : []
  return {
    medianUsd: median,
    thresholdUsd: st && s.structuring_on ? st.firm_callback_threshold_usd : null,
    baseline: median === null ? [] : syntheticBaseline(f.id, median),
    splits,
    active: { daysAgo: 0, usd: f.event.amount_usd },
    activeFill: ACTIVE_FILL[s.adapter_mode],
    note: median === null ? `No trailing 12-month disbursement median on file · ${f.title}` : null,
  }
}

/** $5K, $10K, $500K, $1M, $1.42M: the axis and tip money format. */
export function usdShort(n: number) {
  if (n >= 1e6) return `$${+(n / 1e6).toFixed(2)}M`
  if (n >= 1e3) return `$${+(n / 1e3).toFixed(1)}K`
  return `$${n}`
}
