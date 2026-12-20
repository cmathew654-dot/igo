import { describe, it, expect } from 'vitest'
import type { CaseState, Regime, ReviewerActionBody, StampedAction } from '../types'
import { CASES } from '../fixtures/cases'
import { initialState, reducer } from '../state/reducer'
import { applicableRules, classifyCase, computeObligations, nextBindingDeadline, ruleDeterminations, structuringAggregate, trailingMultiple } from './engine'
import { toIso } from './calendar'

const REGIMES: Regime[] = ['DUAL_REG_BD_CA', 'BROKER_DEALER_FINRA', 'STANDALONE_RIA_CA']
// reviewer actions here get a stock rationale; these tests are about clocks, not reasons
const run = (s: CaseState, ...actions: Array<StampedAction | ReviewerActionBody>) =>
  actions.reduce((st, a) => reducer(st, { rationale: 'Engine test.', ...a } as StampedAction), s)

function c01WithHold(regime: Regime) {
  return run(initialState('C01', { regime, role: 'REGISTERED_PRINCIPAL_24' }), { type: 'PLACE_HOLD' })
}

describe('engine', () => {
  it('Case 01 FINRA 2165 due dates: 2 / 15 / 25 / 55 bd across the holidays', () => {
    let s = c01WithHold('BROKER_DEALER_FINRA')
    expect(s.hold.placed_bd).toBe(0)
    const ob = (st: typeof s) => Object.fromEntries(computeObligations(CASES.C01, st).map((o) => [o.id, o]))
    expect(toIso(ob(s).finra2165_notify_parties.due_date!)).toBe('2026-12-21')
    expect(ob(s).finra2165_notify_parties.due_bd).toBe(2)
    expect(ob(s).finra2165_hold_expiry.due_bd).toBe(15)
    expect(toIso(ob(s).finra2165_hold_expiry.due_date!)).toBe('2027-01-11')
    s = run(s, { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(ob(s).finra2165_hold_expiry.due_bd).toBe(25)
    expect(toIso(ob(s).finra2165_hold_expiry.due_date!)).toBe('2027-01-26')
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(ob(s).finra2165_hold_expiry.due_bd).toBe(55)
    expect(toIso(ob(s).finra2165_hold_expiry.due_date!)).toBe('2027-03-10')
  })

  it('Case 03 (age 54, no impairment) never gets FINRA 2165 under any regime', () => {
    for (const r of REGIMES) {
      expect(classifyCase(CASES.C03, r)).toBe('ATO_FRAUD_OPS_HOLD')
      expect(applicableRules(CASES.C03, r)).not.toContain('FINRA_2165')
      expect(applicableRules(CASES.C03, r)).not.toContain('CA_WIC_15630_2')
    }
  })

  it('classifies every case', () => {
    expect(classifyCase(CASES.C01, 'DUAL_REG_BD_CA')).toBe('SPECIFIED_ADULT_EXPLOITATION_HOLD')
    expect(classifyCase(CASES.C02, 'DUAL_REG_BD_CA')).toBe('NON_2165_ESTATE_HOLD')
    expect(classifyCase(CASES.C04, 'DUAL_REG_BD_CA')).toBe('ADULT_65_PLUS_INFO_ONLY')
  })

  it('DUAL shows both rails; FINRA rules never apply to a standalone RIA', () => {
    expect(applicableRules(CASES.C01, 'DUAL_REG_BD_CA')).toEqual(['FINRA_2165', 'FINRA_4512', 'FINRA_4511_SEA_17A4', 'CA_WIC_15630_2'])
    expect(applicableRules(CASES.C01, 'STANDALONE_RIA_CA')).toEqual(['CA_WIC_15630_2'])
    const ids = computeObligations(CASES.C01, c01WithHold('DUAL_REG_BD_CA')).map((o) => o.rule_id)
    expect(ids).toContain('FINRA_2165')
    expect(ids).toContain('CA_WIC_15630_2')
  })

  it('CA 15630.1 (banks and credit unions) never applies to a BD or RIA', () => {
    for (const r of REGIMES) for (const id of ['C01', 'C02', 'C03', 'C04'] as const) expect(applicableRules(CASES[id], r)).not.toContain('CA_WIC_15630_1')
  })

  it('rule determinations cover every rule with a plain-English reason', () => {
    const c03 = ruleDeterminations(CASES.C03, 'DUAL_REG_BD_CA')
    expect(c03).toHaveLength(8)
    expect(c03.find((d) => d.rule_id === 'FINRA_2165')).toMatchObject({ applies: false, reason: expect.stringMatching(/54 with no impairment flag, so not a Specified Adult/) })
    const ria = ruleDeterminations(CASES.C01, 'STANDALONE_RIA_CA')
    for (const id of ['FINRA_2165', 'FINRA_4512']) expect(ria.find((d) => d.rule_id === id)?.reason).toMatch(/only to FINRA-member broker-dealers/)
    expect(ria.find((d) => d.rule_id === 'CA_WIC_15630_2')?.applies).toBe(true)
    expect(ria.find((d) => d.rule_id === 'CA_WIC_15630_1')?.reason).toMatch(/banks and credit unions only/)
  })

  it('DUAL: the earliest clock binds; a CA agency request moves it to 25', () => {
    let s = run(c01WithHold('DUAL_REG_BD_CA'), { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(s.hold).toMatchObject({ finra_expires_bd: 25, ca_expires_bd: 15, expires_bd: 15 })
    s = run(s, { type: 'LOG_CA_AGENCY_EXTENSION_REQUEST', agency: 'APS' })
    expect(s.hold).toMatchObject({ finra_expires_bd: 25, ca_expires_bd: 25, expires_bd: 25 })
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.hold).toMatchObject({ finra_expires_bd: 55, ca_expires_bd: 25, expires_bd: 25 })
    const ob = Object.fromEntries(computeObligations(CASES.C01, s).map((o) => [o.id, o]))
    expect(ob.finra2165_hold_expiry.due_bd).toBe(55)
    expect(ob.ca15630_2_delay_expiry.due_bd).toBe(25)
  })

  it('STANDALONE_RIA_CA: agency request gives 25; self-extensions stay forbidden', () => {
    let s = run(c01WithHold('STANDALONE_RIA_CA'), { type: 'LOG_CA_AGENCY_EXTENSION_REQUEST', agency: 'DFPI' })
    expect(s.hold).toMatchObject({ finra_expires_bd: null, ca_expires_bd: 25, expires_bd: 25 })
    s = run(s, { type: 'LOG_CA_AGENCY_EXTENSION_REQUEST', agency: 'APS' })
    expect(s.last_denial?.reason).toBe('ALREADY_DONE')
    s = run(s, { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(s.last_denial?.reason).toBe('REGIME_FORBIDS_SELF_EXTENSION')
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.last_denial?.reason).toBe('REGIME_FORBIDS_SELF_EXTENSION')
    expect(s.hold.expires_bd).toBe(25)
  })

  it('CA agency notice is met only when APS, law enforcement and the DFPI are all notified', () => {
    let s = run(c01WithHold('STANDALONE_RIA_CA'), { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'LOG_AGENCY_REPORT', agency: 'LAW_ENFORCEMENT' })
    const st = () => computeObligations(CASES.C01, s).find((o) => o.id === 'ca15630_2_notify_agencies')?.status
    expect(st()).not.toBe('MET')
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'DFPI' })
    expect(st()).toBe('MET')
    const written = computeObligations(CASES.C01, s).find((o) => o.id === 'ca15630_2_written_report')
    expect(written).toMatchObject({ unit: 'WORKING_DAY', due_bd: 2, anchor: 'REPORT' })
    s = run(s, { type: 'FILE_WRITTEN_REPORT' })
    expect(computeObligations(CASES.C01, s).find((o) => o.id === 'ca15630_2_written_report')?.status).toBe('MET')
  })

  it('picks the earliest binding deadline', () => {
    const dual = nextBindingDeadline(computeObligations(CASES.C01, c01WithHold('DUAL_REG_BD_CA')))
    expect(dual?.id).toBe('ca15630_2_report_initial')
    expect(dual?.due_bd).toBe(0)
    const finra = nextBindingDeadline(computeObligations(CASES.C01, c01WithHold('BROKER_DEALER_FINRA')))
    expect(finra?.due_bd).toBe(2)
    expect(finra?.rule_id).toBe('FINRA_2165')
  })

  it('obligations are NOT_TRIGGERED before a hold and every one carries a citation', () => {
    const obs = computeObligations(CASES.C01, initialState('C01'))
    expect(obs.find((o) => o.id === 'finra2165_notify_parties')?.status).toBe('NOT_TRIGGERED')
    for (const o of obs) expect(o.citation.length).toBeGreaterThan(0)
  })

  it('aggregates cross-account structuring: 3 transfers across 3 accounts = $139,700 flagged', () => {
    const s = reducer(initialState('C01'), { type: 'TOGGLE_STRUCTURING', on: true })
    expect(structuringAggregate(CASES.C01, s)).toMatchObject({
      count: 3,
      account_count: 3,
      aggregate_usd: 139_700,
      window_bd: 5,
      all_under_threshold: true,
      flagged: true,
    })
    expect(structuringAggregate(CASES.C01, initialState('C01'))).toBeNull()
  })

  it('computes the 18.5x trailing multiple', () => {
    expect(trailingMultiple(CASES.C01)).toBe(18.5)
  })
})
