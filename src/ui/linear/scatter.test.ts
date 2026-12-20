import { describe, expect, it } from 'vitest'
import { CASES } from '../../fixtures/cases'
import { initialState, reducer } from '../../state/reducer'
import { BASELINE_N, scatterData, syntheticBaseline, usdShort } from './scatter'

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[(xs.length - 1) / 2]

describe('outlier scatter data', () => {
  it('C01: a seeded 12-month baseline whose median is the fixture median, the $185K request at day 0', () => {
    const d = scatterData(CASES.C01, initialState('C01'))
    expect(d.medianUsd).toBe(10_000)
    expect(d.baseline).toHaveLength(BASELINE_N)
    expect(median(d.baseline.map((p) => p.usd))).toBe(10_000)
    for (const p of d.baseline) {
      expect(p.daysAgo).toBeGreaterThanOrEqual(7)
      expect(p.daysAgo).toBeLessThanOrEqual(365)
      expect(p.usd).toBeLessThan(185_000)
    }
    expect(d.active).toEqual({ daysAgo: 0, usd: 185_000 })
    expect(d.note).toBeNull()
  })

  it('is deterministic per case id and differs between ids', () => {
    expect(syntheticBaseline('C01', 10_000)).toEqual(syntheticBaseline('C01', 10_000))
    expect(syntheticBaseline('C01', 10_000)).not.toEqual(syntheticBaseline('C02', 10_000))
  })

  it('splits appear only with the switch on: 3 × $49K at 1, 3, 5 days ago', () => {
    const s = initialState('C01')
    expect(scatterData(CASES.C01, s).splits).toEqual([])
    const on = reducer(s, { type: 'TOGGLE_STRUCTURING', on: true })
    expect(scatterData(CASES.C01, on).splits).toEqual([1, 3, 5].map((daysAgo) => ({ daysAgo, usd: 49_000 })))
  })

  it('C02-C04: no median on file means no baseline, no splits, and a note in the fixture title', () => {
    for (const id of ['C02', 'C03', 'C04'] as const) {
      const d = scatterData(CASES[id], initialState(id))
      expect(d.medianUsd).toBeNull()
      expect(d.baseline).toEqual([])
      expect(d.splits).toEqual([])
      expect(d.note).toBe(`No trailing 12-month disbursement median on file · ${CASES[id].title}`)
    }
  })

  it('the active fill follows the adapter mode', () => {
    const s = initialState('C01')
    const fill = (mode: 'ANOMALY' | 'CLEAN' | 'OFFLINE') => scatterData(CASES.C01, reducer(s, { type: 'SET_ADAPTER_MODE', mode })).activeFill
    expect([fill('ANOMALY'), fill('CLEAN'), fill('OFFLINE')]).toEqual(['#eb5757', '#27a644', '#f0bf00'])
  })

  it('formats money short', () => {
    expect([usdShort(5_000), usdShort(10_000), usdShort(185_000), usdShort(1_000_000), usdShort(1_420_000)]).toEqual(['$5K', '$10K', '$185K', '$1M', '$1.42M'])
  })
})
