import { describe, it, expect } from 'vitest'
import type { CaseState, Role, StampedAction } from '../types'
import { CASES } from '../fixtures/cases'
import { mockAdapter } from '../signal/mockAdapter'
import { computeObligations } from '../rules/engine'
import { initialState, reducer } from './reducer'
import { posture, releaseGate } from './selectors'

const run = (s: CaseState, ...actions: StampedAction[]) => actions.reduce(reducer, s)
const as = (role: Role): StampedAction => ({ type: 'SET_ROLE', role })

function c01Hold(regime: CaseState['regime'] = 'DUAL_REG_BD_CA') {
  return run(initialState('C01', { regime, role: 'REGISTERED_PRINCIPAL_24' }), { type: 'PLACE_HOLD' })
}

describe('reducer guards', () => {
  it('+30 without an agency report is AGENCY_REPORT_REQUIRED', () => {
    const s = run(c01Hold(), { type: 'EXTEND_INTERNAL_REVIEW' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.last_denial?.reason).toBe('AGENCY_REPORT_REQUIRED')
    expect(s.hold.stage).toBe('INTERNAL_EXTENSION')
  })

  it('+30 straight from the initial hold is EXTENSION_SEQUENCE_INVALID', () => {
    const s = run(c01Hold(), { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.last_denial?.reason).toBe('EXTENSION_SEQUENCE_INVALID')
  })

  it('an extension past 55 bd is MAX_HOLD_EXCEEDED', () => {
    let s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'EXTEND_INTERNAL_REVIEW' }, { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.hold.expires_bd).toBe(55)
    s = run(s, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.last_denial?.reason).toBe('MAX_HOLD_EXCEEDED')
    s = run(s, { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(s.last_denial?.reason).toBe('MAX_HOLD_EXCEEDED')
    expect(s.hold.expires_bd).toBe(55)
  })

  it('STANDALONE_RIA_CA blocks both self-extensions', () => {
    let s = run(c01Hold('STANDALONE_RIA_CA'), { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(s.last_denial?.reason).toBe('REGIME_FORBIDS_SELF_EXTENSION')
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'APS' }, { type: 'EXTEND_AGENCY_REPORTED' })
    expect(s.last_denial?.reason).toBe('REGIME_FORBIDS_SELF_EXTENSION')
    expect(s.hold.expires_bd).toBe(15)
  })

  it('switching to STANDALONE_RIA_CA during an extension falls back to the CA clock', () => {
    let s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(s.hold.expires_bd).toBe(25)
    s = run(s, { type: 'SET_REGIME', regime: 'STANDALONE_RIA_CA' })
    expect(s.hold.expires_bd).toBe(15)
    expect(s.hold.basis).not.toContain('FINRA_2165')
  })

  it('Trusted Contact carve-out: role, rationale length, then escalation', () => {
    const base = run(c01Hold(), { type: 'SCRUB_TO', bd: 1 })
    let s = run(base, as('OPS_ANALYST'), { type: 'SUPPRESS_TC_NOTICE', rationale: 'x'.repeat(40) })
    expect(s.last_denial?.reason).toBe('ROLE_NOT_AUTHORIZED')
    expect(s.tc.status).toBe('PENDING')
    s = run(base, { type: 'SUPPRESS_TC_NOTICE', rationale: 'y'.repeat(19) })
    expect(s.last_denial?.reason).toBe('RATIONALE_TOO_SHORT')
    s = run(base, { type: 'SUPPRESS_TC_NOTICE', rationale: 'Sister named by client as the person pushing the wire.' })
    expect(s.tc.status).toBe('SUPPRESSED')
    expect(s.tc.by).toBe('REGISTERED_PRINCIPAL_24')
    const obs = Object.fromEntries(computeObligations(CASES.C01, s).map((o) => [o.id, o]))
    expect(obs.finra2165_notify_tc.status).toBe('SUPPRESSED')
    for (const id of ['ca15630_2_report_initial', 'ca15630_2_written_report']) {
      expect(obs[id].due_bd).toBeLessThanOrEqual(s.scrub_bd)
      expect(['DUE_SOON', 'EXPIRED']).toContain(obs[id].status)
    }
    expect(obs.ca15630_2_written_report.due_bd).toBe(1)
    expect(obs.ca15630_2_written_report.unit).toBe('IMMEDIATE')
  })

  it('FINRA-only suppression adds an immediate agency escalation', () => {
    const s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'SUPPRESS_TC_NOTICE', rationale: 'Sister named by client as the person pushing the wire.' })
    const esc = computeObligations(CASES.C01, s).find((o) => o.id === 'escalation_agency_report')
    expect(esc).toMatchObject({ due_bd: 0, unit: 'IMMEDIATE' })
  })

  it('Case 04 fast path: analyst clears both gates, principal approves', async () => {
    const f = CASES.C04
    let s = initialState('C04')
    s = run(s, { type: 'CLEAR_GATE', gate_id: 'escrow_callback' }, { type: 'CLEAR_GATE', gate_id: 'wire_instructions_match' })
    const response = await mockAdapter.request(f.signal_request, s.adapter_mode)
    s = run(s, { type: 'SIGNAL_RECEIVED', response }, as('REGISTERED_PRINCIPAL_24'))
    expect(releaseGate(f, s).allowed).toBe(true)
    s = run(s, { type: 'APPROVE_RELEASE' })
    expect(s.released).toEqual({ by: 'REGISTERED_PRINCIPAL_24', sim_bd: 0 })
    expect(posture(f, s)).toBe('CLEARED')
  })

  it('Case 04 OFFLINE signal fails closed', async () => {
    const f = CASES.C04
    let s = run(initialState('C04'), { type: 'SET_ADAPTER_MODE', mode: 'OFFLINE' })
    s = run(s, { type: 'CLEAR_GATE', gate_id: 'escrow_callback' }, { type: 'CLEAR_GATE', gate_id: 'wire_instructions_match' })
    const response = await mockAdapter.request(f.signal_request, s.adapter_mode)
    s = run(s, { type: 'SIGNAL_RECEIVED', response }, as('REGISTERED_PRINCIPAL_24'), { type: 'APPROVE_RELEASE' })
    expect(s.last_denial?.reason).toBe('IDENTITY_SIGNAL_UNAVAILABLE')
    expect(s.last_denial?.message).toBe('IDENTITY_SIGNAL_UNAVAILABLE — MANUAL_REVIEW_REQUIRED')
    expect(s.released).toBeNull()
    expect(posture(f, s)).toBe('HOLD')
  })

  it('dual control: a principal who cleared a gate cannot approve', async () => {
    const f = CASES.C04
    let s = initialState('C04', { role: 'REGISTERED_PRINCIPAL_24' })
    const response = await mockAdapter.request(f.signal_request, 'CLEAN')
    s = run(s, { type: 'SIGNAL_RECEIVED', response }, { type: 'CLEAR_GATE', gate_id: 'escrow_callback' }, { type: 'CLEAR_GATE', gate_id: 'wire_instructions_match' })
    s = run(s, { type: 'APPROVE_RELEASE' })
    expect(s.last_denial?.reason).toBe('ROLE_NOT_AUTHORIZED')
    expect(s.last_denial?.message).toMatch(/dual control/i)
    expect(s.released).toBeNull()
    s = run(s, as('CCO_COMPLIANCE'), { type: 'APPROVE_RELEASE' })
    expect(s.released?.by).toBe('CCO_COMPLIANCE')
  })

  it('logs DENIED attempts with a gapless seq and skips SCRUB_TO / SET_ROLE', () => {
    const at = '2026-12-17T18:00:00.000Z'
    const s = run(initialState('C01'), { type: 'SCRUB_TO', bd: 3 }, { type: 'PLACE_HOLD', at_utc: at }, as('REGISTERED_PRINCIPAL_24'), { type: 'PLACE_HOLD' })
    expect(s.log.map((e) => [e.action, e.outcome])).toEqual([
      ['CASE_OPENED', 'APPLIED'],
      ['PLACE_HOLD', 'DENIED'],
      ['PLACE_HOLD', 'APPLIED'],
    ])
    expect(s.log.map((e) => e.seq)).toEqual([0, 1, 2])
    expect(s.log[1]).toMatchObject({ at_utc: at, sim_bd: 3, actor_role: 'OPS_ANALYST' })
    expect(s.log[2].at_utc).toBe('1970-01-01T00:00:00.000Z')
    expect(s.hold.placed_bd).toBe(3)
  })

  it('an unavailable signal blocks release on every case, and SET_ADAPTER_MODE drops a stale signal', async () => {
    for (const id of ['C01', 'C02', 'C03', 'C04'] as const) {
      expect(releaseGate(CASES[id], initialState(id)).blockers[0].reason).toBe('IDENTITY_SIGNAL_UNAVAILABLE')
    }
    const response = await mockAdapter.request(CASES.C04.signal_request, 'CLEAN')
    const s = run(initialState('C04'), { type: 'SIGNAL_RECEIVED', response }, { type: 'SET_ADAPTER_MODE', mode: 'OFFLINE' })
    expect(s.signal).toBeNull()
  })

  it('tamper locks release', async () => {
    const f = CASES.C04
    const response = await mockAdapter.request(f.signal_request, 'CLEAN')
    const s = run(initialState('C04'), { type: 'SIGNAL_RECEIVED', response }, { type: 'SET_TAMPERED', tampered: true })
    expect(releaseGate(f, s).blockers[0].reason).toBe('TAMPER_DETECTED')
    expect(posture(f, s)).toBe('HOLD')
  })

  it('an expired statutory hold locks until CCO escalation', () => {
    const s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'SCRUB_TO', bd: 16 }, { type: 'EXTEND_INTERNAL_REVIEW' })
    expect(s.last_denial?.reason).toBe('HOLD_EXPIRED_LOCKED')
    expect(releaseGate(CASES.C01, s).blockers.map((b) => b.reason)).toContain('HOLD_EXPIRED_LOCKED')
  })

  it('Case 01 releases only after every gate, CCO escalation and a second signer', async () => {
    const f = CASES.C01
    const response = await mockAdapter.request(f.signal_request, 'ANOMALY')
    let s = run(c01Hold(), { type: 'SIGNAL_RECEIVED', response })
    expect(posture(f, s)).toBe('HOLD')
    s = run(s, as('OPS_ANALYST'), { type: 'CLEAR_GATE', gate_id: 'callback_pre_change_phone' }, { type: 'CLEAR_GATE', gate_id: 'tc_disposition' })
    s = run(s, { type: 'CLEAR_GATE', gate_id: 'principal_review_memo' })
    expect(s.last_denial?.reason).toBe('ROLE_NOT_AUTHORIZED')
    s = run(s, as('REGISTERED_PRINCIPAL_24'), { type: 'CLEAR_GATE', gate_id: 'principal_review_memo' }, { type: 'CLEAR_GATE', gate_id: 'principal_review_memo' })
    expect(s.last_denial?.reason).toBe('ALREADY_DONE')
    expect(releaseGate(f, s).allowed).toBe(false)
    s = run(s, as('CCO_COMPLIANCE'), { type: 'CCO_ESCALATE' }, { type: 'APPROVE_RELEASE' })
    expect(s.released?.by).toBe('CCO_COMPLIANCE')
    expect(s.hold.stage).toBe('RELEASED')
  })
})
