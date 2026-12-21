import { describe, it, expect } from 'vitest'
import type { CaseState, ReviewerAction, ReviewerActionBody, Role, StampedAction } from '../types'
import { ACTOR_NAMES, CASES } from '../fixtures/cases'
import { mockAdapter } from '../signal/mockAdapter'
import { computeObligations } from '../rules/engine'
import { sealDrafts } from '../ledger/chain'
import { DEFAULT_RATIONALE, initialState, reducer } from './reducer'
import { deskState, posture, releaseGate } from './selectors'

const run = (s: CaseState, ...actions: StampedAction[]) => actions.reduce(reducer, s)
const as = (role: Role): StampedAction => ({ type: 'SET_ROLE', role })
const R = 'Reviewed against the case file.'
const TC_WHY = 'Sister named by client as the person pushing the wire.'

function c01Hold(regime: CaseState['regime'] = 'DUAL_REG_BD_CA') {
  return run(initialState('C01', { regime, role: 'REGISTERED_PRINCIPAL_24' }), { type: 'PLACE_HOLD', rationale: R })
}

describe('reducer guards', () => {
  it('+30 without an agency report is AGENCY_REPORT_REQUIRED', () => {
    const s = run(c01Hold(), { type: 'EXTEND_INTERNAL_REVIEW', rationale: R }, { type: 'EXTEND_AGENCY_REPORTED', rationale: R })
    expect(s.last_denial?.reason).toBe('AGENCY_REPORT_REQUIRED')
    expect(s.hold.stage).toBe('INTERNAL_EXTENSION')
  })

  it('+30 straight from the initial hold is EXTENSION_SEQUENCE_INVALID', () => {
    const s = run(c01Hold(), { type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: R }, { type: 'EXTEND_AGENCY_REPORTED', rationale: R })
    expect(s.last_denial?.reason).toBe('EXTENSION_SEQUENCE_INVALID')
  })

  it('an extension past 55 bd is MAX_HOLD_EXCEEDED', () => {
    let s = run(
      c01Hold('BROKER_DEALER_FINRA'),
      { type: 'EXTEND_INTERNAL_REVIEW', rationale: R },
      { type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: R },
      { type: 'EXTEND_AGENCY_REPORTED', rationale: R },
    )
    expect(s.hold.expires_bd).toBe(55)
    s = run(s, { type: 'EXTEND_AGENCY_REPORTED', rationale: R })
    expect(s.last_denial?.reason).toBe('MAX_HOLD_EXCEEDED')
    s = run(s, { type: 'EXTEND_INTERNAL_REVIEW', rationale: R })
    expect(s.last_denial?.reason).toBe('MAX_HOLD_EXCEEDED')
    expect(s.hold.expires_bd).toBe(55)
  })

  it('STANDALONE_RIA_CA blocks both self-extensions', () => {
    let s = run(c01Hold('STANDALONE_RIA_CA'), { type: 'EXTEND_INTERNAL_REVIEW', rationale: R })
    expect(s.last_denial?.reason).toBe('REGIME_FORBIDS_SELF_EXTENSION')
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: R }, { type: 'EXTEND_AGENCY_REPORTED', rationale: R })
    expect(s.last_denial?.reason).toBe('REGIME_FORBIDS_SELF_EXTENSION')
    expect(s.hold.expires_bd).toBe(15)
  })

  it('switching to STANDALONE_RIA_CA during an extension falls back to the CA clock', () => {
    let s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'EXTEND_INTERNAL_REVIEW', rationale: R })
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
    s = run(base, { type: 'SUPPRESS_TC_NOTICE', rationale: TC_WHY })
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
    const s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'SUPPRESS_TC_NOTICE', rationale: TC_WHY })
    const esc = computeObligations(CASES.C01, s).find((o) => o.id === 'escalation_agency_report')
    expect(esc).toMatchObject({ due_bd: 0, unit: 'IMMEDIATE' })
  })

  it('Case 04 fast path: analyst clears the one gate, principal approves', async () => {
    const f = CASES.C04
    expect(f.gates.map((g) => g.id)).toEqual(['escrow_callback'])
    let s = initialState('C04')
    s = run(s, { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R })
    const response = await mockAdapter.request(f.signal_request, s.adapter_mode)
    s = run(s, { type: 'SIGNAL_RECEIVED', response }, as('REGISTERED_PRINCIPAL_24'))
    expect(releaseGate(f, s).allowed).toBe(true)
    s = run(s, { type: 'APPROVE_RELEASE', rationale: R })
    expect(s.released).toEqual({ by: 'REGISTERED_PRINCIPAL_24', sim_bd: 0 })
    expect(posture(f, s)).toBe('CLEARED')
  })

  it('Case 04 OFFLINE signal fails closed', async () => {
    const f = CASES.C04
    let s = run(initialState('C04'), { type: 'SET_ADAPTER_MODE', mode: 'OFFLINE' })
    s = run(s, { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R })
    const response = await mockAdapter.request(f.signal_request, s.adapter_mode)
    expect(response).toMatchObject({ status: 'TIMEOUT', latency_ms: 2500, risk_band: 'UNKNOWN', phone_tenure_days: null, synthetic_id_score: null })
    s = run(s, { type: 'SIGNAL_RECEIVED', response }, as('REGISTERED_PRINCIPAL_24'), { type: 'APPROVE_RELEASE', rationale: R })
    expect(s.last_denial?.reason).toBe('IDENTITY_SIGNAL_UNAVAILABLE')
    expect(s.last_denial?.message).toBe('IDENTITY_SIGNAL_UNAVAILABLE — MANUAL_REVIEW_REQUIRED')
    expect(s.released).toBeNull()
    expect(posture(f, s)).toBe('HOLD')
  })

  it('dual control: a principal who cleared a gate cannot approve', async () => {
    const f = CASES.C04
    let s = initialState('C04', { role: 'REGISTERED_PRINCIPAL_24' })
    const response = await mockAdapter.request(f.signal_request, 'CLEAN')
    s = run(s, { type: 'SIGNAL_RECEIVED', response }, { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R })
    s = run(s, { type: 'APPROVE_RELEASE', rationale: R })
    expect(s.last_denial?.reason).toBe('ROLE_NOT_AUTHORIZED')
    expect(s.last_denial?.message).toMatch(/dual control/i)
    expect(s.released).toBeNull()
    s = run(s, as('CCO_COMPLIANCE'), { type: 'APPROVE_RELEASE', rationale: R })
    expect(s.released?.by).toBe('CCO_COMPLIANCE')
  })

  it('logs DENIED attempts and role switches with a gapless seq and skips SCRUB_TO', () => {
    const at = '2026-12-17T18:00:00.000Z'
    const s = run(
      initialState('C01'),
      { type: 'SCRUB_TO', bd: 3 },
      { type: 'PLACE_HOLD', at_utc: at, rationale: R },
      as('REGISTERED_PRINCIPAL_24'),
      { type: 'PLACE_HOLD', rationale: R },
    )
    expect(s.log.map((e) => [e.action, e.outcome])).toEqual([
      ['CASE_OPENED', 'APPLIED'],
      ['PLACE_HOLD', 'DENIED'],
      ['SET_ROLE', 'APPLIED'],
      ['PLACE_HOLD', 'APPLIED'],
    ])
    expect(s.log.map((e) => e.seq)).toEqual([0, 1, 2, 3])
    expect(s.log[1]).toMatchObject({ at_utc: at, sim_bd: 3, actor_role: 'OPS_ANALYST', actor_name: 'Dana Whitfield', rationale: R })
    expect(s.log[3]).toMatchObject({ actor_name: 'Marcus Ilunga' })
    expect(s.log[3].at_utc).toBe('1970-01-01T00:00:00.000Z')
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
    const s = run(c01Hold('BROKER_DEALER_FINRA'), { type: 'SCRUB_TO', bd: 16 }, { type: 'EXTEND_INTERNAL_REVIEW', rationale: R })
    expect(s.last_denial?.reason).toBe('HOLD_EXPIRED_LOCKED')
    expect(releaseGate(CASES.C01, s).blockers.map((b) => b.reason)).toContain('HOLD_EXPIRED_LOCKED')
  })

  it('Case 01 releases only after every gate, CCO escalation and a second signer', async () => {
    const f = CASES.C01
    const response = await mockAdapter.request(f.signal_request, 'ANOMALY')
    let s = run(c01Hold(), { type: 'SIGNAL_RECEIVED', response })
    expect(posture(f, s)).toBe('HOLD')
    s = run(s, as('OPS_ANALYST'), { type: 'CLEAR_GATE', gate_id: 'callback_pre_change_phone', rationale: R })
    s = run(s, { type: 'CLEAR_GATE', gate_id: 'principal_review_memo', rationale: R })
    expect(s.last_denial?.reason).toBe('ROLE_NOT_AUTHORIZED')
    s = run(
      s,
      as('REGISTERED_PRINCIPAL_24'),
      { type: 'CLEAR_GATE', gate_id: 'principal_review_memo', rationale: R },
      { type: 'CLEAR_GATE', gate_id: 'principal_review_memo', rationale: R },
    )
    expect(s.last_denial?.reason).toBe('ALREADY_DONE')
    expect(releaseGate(f, s).allowed).toBe(false)
    // Still blocked until statutory notices and agency reports are complete.
    s = run(s, as('CCO_COMPLIANCE'), { type: 'CCO_ESCALATE', rationale: R }, { type: 'APPROVE_RELEASE', rationale: R })
    expect(s.released).toBeNull()
    s = run(
      s,
      { type: 'NOTIFY_AUTHORIZED_PARTIES', rationale: R },
      { type: 'NOTIFY_TRUSTED_CONTACT', rationale: R },
      as('OPS_ANALYST'),
      { type: 'CLEAR_GATE', gate_id: 'tc_disposition', rationale: R },
      as('CCO_COMPLIANCE'),
      { type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: R },
      { type: 'LOG_AGENCY_REPORT', agency: 'LAW_ENFORCEMENT', rationale: R },
      { type: 'LOG_AGENCY_REPORT', agency: 'DFPI', rationale: R },
      { type: 'APPROVE_RELEASE', rationale: R },
    )
    expect(s.released?.by).toBe('CCO_COMPLIANCE')
    expect(s.hold.stage).toBe('RELEASED')
  })
})

const EVERY_REVIEWER: ReviewerActionBody[] = [
  { type: 'ACK_RULE', rule_id: 'FINRA_2165' },
  { type: 'CLEAR_GATE', gate_id: 'callback_pre_change_phone' },
  { type: 'PLACE_HOLD' },
  { type: 'NOTIFY_AUTHORIZED_PARTIES' },
  { type: 'NOTIFY_TRUSTED_CONTACT' },
  { type: 'SUPPRESS_TC_NOTICE' },
  { type: 'EXTEND_INTERNAL_REVIEW' },
  { type: 'LOG_AGENCY_REPORT', agency: 'APS' },
  { type: 'EXTEND_AGENCY_REPORTED' },
  { type: 'LOG_CA_AGENCY_EXTENSION_REQUEST', agency: 'APS' },
  { type: 'FILE_WRITTEN_REPORT' },
  { type: 'CCO_ESCALATE' },
  { type: 'APPROVE_RELEASE' },
]

describe('rationale and actor on every ledger entry', () => {
  it('every reviewer action with a blank rationale is denied RATIONALE_REQUIRED and logged', () => {
    for (const blank of ['', '   ']) {
      for (const a of EVERY_REVIEWER) {
        const base = initialState('C01', { role: 'CCO_COMPLIANCE' })
        const s = reducer(base, { ...a, rationale: blank } as ReviewerAction)
        expect(s.last_denial?.reason, a.type).toBe('RATIONALE_REQUIRED')
        expect(s.log[s.log.length - 1]).toMatchObject({ action: a.type, outcome: 'DENIED', detail: { reason: 'RATIONALE_REQUIRED' } })
        expect(s.log[s.log.length - 1].rationale.trim(), a.type).not.toBe('')
      }
    }
  })

  it('role check outranks the missing rationale', () => {
    const s = reducer(initialState('C01'), { type: 'PLACE_HOLD', rationale: '' })
    expect(s.last_denial?.reason).toBe('ROLE_NOT_AUTHORIZED')
  })

  it('every reviewer action except the TC suppression has a canned rationale', () => {
    for (const a of EVERY_REVIEWER) {
      const canned = (DEFAULT_RATIONALE as Partial<Record<string, string>>)[a.type]
      if (a.type === 'SUPPRESS_TC_NOTICE') expect(canned).toBeUndefined()
      else expect(canned?.trim().length, a.type).toBeGreaterThan(0)
    }
    expect(ACTOR_NAMES).toEqual({ OPS_ANALYST: 'Dana Whitfield', REGISTERED_PRINCIPAL_24: 'Marcus Ilunga', CCO_COMPLIANCE: 'Ruth Okafor' })
  })

  it('rationale_source is logged in the hashed detail', async () => {
    const response = await mockAdapter.request(CASES.C01.signal_request, 'ANOMALY')
    const s = run(
      initialState('C01', { role: 'REGISTERED_PRINCIPAL_24' }),
      { type: 'SIGNAL_RECEIVED', response },
      { type: 'PLACE_HOLD', rationale: 'Holding the wire: new LLC, 18.5x median.', rationale_source: 'TYPED' },
    )
    const e = s.log[s.log.length - 1]
    expect(e).toMatchObject({ action: 'PLACE_HOLD', outcome: 'APPLIED', detail: { rationale_source: 'TYPED' } })
    const edited = s.log.map((x, i) => (i === s.log.length - 1 ? { ...x, detail: { rationale_source: 'EDITED' } } : x))
    const [a, b] = await Promise.all([sealDrafts(s.log, []), sealDrafts(edited, [])])
    expect(a[a.length - 1].entry_hash).not.toBe(b[b.length - 1].entry_hash)
  })

  it('a scripted Case 01 session stamps actor, name, rationale and a PT timestamp on every entry', async () => {
    const at = '2026-12-16T22:10:00.000Z'
    const response = await mockAdapter.request(CASES.C01.signal_request, 'ANOMALY')
    const s = run(
      initialState('C01', { role: 'REGISTERED_PRINCIPAL_24', at_utc: at }),
      { type: 'SIGNAL_RECEIVED', response, at_utc: at },
      { type: 'PLACE_HOLD', rationale: DEFAULT_RATIONALE.PLACE_HOLD, at_utc: at },
      { type: 'EXTEND_INTERNAL_REVIEW', rationale: DEFAULT_RATIONALE.EXTEND_INTERNAL_REVIEW, at_utc: at },
      { type: 'NOTIFY_AUTHORIZED_PARTIES', rationale: DEFAULT_RATIONALE.NOTIFY_AUTHORIZED_PARTIES, at_utc: at },
      { type: 'SUPPRESS_TC_NOTICE', rationale: TC_WHY, at_utc: at },
      { type: 'SCRUB_TO', bd: 5 },
      { type: 'SET_REGIME', regime: 'BROKER_DEALER_FINRA', at_utc: at },
      { type: 'SET_ADAPTER_MODE', mode: 'CLEAN', at_utc: at },
      { type: 'TOGGLE_STRUCTURING', on: true, at_utc: at },
      { type: 'PLACE_HOLD', rationale: DEFAULT_RATIONALE.PLACE_HOLD, at_utc: at }, // denied: already placed
    )
    expect(s.log.length).toBe(8)
    expect(s.log.some((e) => e.outcome === 'DENIED')).toBe(true)
    expect(s.log.some((e) => e.action === 'SET_REGIME' || e.action === 'TOGGLE_STRUCTURING')).toBe(false)
    for (const e of s.log) {
      expect(e.actor_role).toBeTruthy()
      expect(e.actor_name.trim()).not.toBe('')
      expect(e.rationale.trim()).not.toBe('')
      expect(e.timestamp_pt).toMatch(/ PT$/)
      expect(e.timestamp_pt).not.toMatch(/Z|UTC/)
    }
    expect(s.log[0].timestamp_pt).toBe('Wed Dec 16, 2026 · 2:10 PM PT')
    expect(s.log[1]).toMatchObject({ action: 'SIGNAL_RECEIVED', actor_role: 'REGISTERED_PRINCIPAL_24', actor_name: 'Identity check service' })
    expect(s.log[2]).toMatchObject({ action: 'PLACE_HOLD', actor_name: 'Marcus Ilunga', rationale: DEFAULT_RATIONALE.PLACE_HOLD })
    expect(s.log[5]).toMatchObject({ action: 'SUPPRESS_TC_NOTICE', rationale: TC_WHY })
  })
})

describe('deskState', () => {
  it('walks Case 01 through the hold states', async () => {
    const f = CASES.C01
    const response = await mockAdapter.request(f.signal_request, 'ANOMALY')
    let s = initialState('C01', { regime: 'BROKER_DEALER_FINRA', role: 'REGISTERED_PRINCIPAL_24' })
    expect(deskState(f, s)).toBe('INTAKE')
    s = run(s, { type: 'SIGNAL_RECEIVED', response })
    expect(deskState(f, s)).toBe('MANUAL_HOLD_PENDING')
    s = run(s, { type: 'PLACE_HOLD', rationale: R })
    expect(deskState(f, s)).toBe('HOLD_ACTIVE_INIT')
    const expired = run(s, { type: 'SCRUB_TO', bd: 16 })
    expect(deskState(f, expired)).toBe('EXPIRED_LOCKED')
    expect(deskState(f, run(expired, as('CCO_COMPLIANCE'), { type: 'CCO_ESCALATE', rationale: R }))).toBe('ESCALATED_BLOCKED')
    s = run(s, { type: 'EXTEND_INTERNAL_REVIEW', rationale: R })
    expect(deskState(f, s)).toBe('HOLD_EXT_INTERNAL')
    s = run(s, { type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: R }, { type: 'EXTEND_AGENCY_REPORTED', rationale: R })
    expect(deskState(f, s)).toBe('HOLD_EXT_AGENCY')
  })

  it('Case 04: clean is fast path, offline is manual, released is cleared', async () => {
    const f = CASES.C04
    const clean = run(initialState('C04'), { type: 'SIGNAL_RECEIVED', response: await mockAdapter.request(f.signal_request, 'CLEAN') })
    expect(deskState(f, clean)).toBe('FAST_PATH_REVIEW')
    const offline = run(initialState('C04'), { type: 'SIGNAL_RECEIVED', response: await mockAdapter.request(f.signal_request, 'OFFLINE') })
    expect(deskState(f, offline)).toBe('MANUAL_HOLD_PENDING')
    const released = run(clean, { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R }, as('REGISTERED_PRINCIPAL_24'), { type: 'APPROVE_RELEASE', rationale: R })
    expect(released.released).not.toBeNull()
    expect(deskState(f, released)).toBe('CLEARED_APPROVED')
  })
})

describe('closed-case, expiry, and TC-gate invariants', () => {
  it('denies PLACE_HOLD after REJECT_REQUEST', () => {
    const s = run(
      initialState('C01', { role: 'REGISTERED_PRINCIPAL_24' }),
      { type: 'REJECT_REQUEST', rationale: 'Unverified third-party request; rejecting wire pending visit.' },
      { type: 'PLACE_HOLD', rationale: R },
    )
    expect(s.hold.stage).toBe('NONE')
    expect(s.last_denial?.reason).toBe('ALREADY_DONE')
  })

  it('denies NOTIFY_* after APPROVE_RELEASE or REJECT_REQUEST', async () => {
    const rejected = run(
      initialState('C01', { role: 'REGISTERED_PRINCIPAL_24' }),
      { type: 'REJECT_REQUEST', rationale: 'Unverified third-party request; rejecting wire pending visit.' },
      { type: 'NOTIFY_TRUSTED_CONTACT', rationale: R },
    )
    expect(rejected.tc.status).toBe('PENDING')
    expect(rejected.last_denial?.reason).toBe('ALREADY_DONE')

    const clean = run(initialState('C04'), { type: 'SIGNAL_RECEIVED', response: await mockAdapter.request(CASES.C04.signal_request, 'CLEAN') })
    const approved = run(
      clean,
      { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R },
      as('REGISTERED_PRINCIPAL_24'),
      { type: 'APPROVE_RELEASE', rationale: R },
      { type: 'NOTIFY_AUTHORIZED_PARTIES', rationale: R },
    )
    expect(approved.last_denial?.reason).toBe('ALREADY_DONE')
  })

  it('denies +10 bd extension past expires_bd even after CCO escalation', () => {
    const s = run(
      initialState('C01', { regime: 'BROKER_DEALER_FINRA', role: 'REGISTERED_PRINCIPAL_24' }),
      { type: 'PLACE_HOLD', rationale: R },
      { type: 'SCRUB_TO', bd: 16 },
      as('CCO_COMPLIANCE'),
      { type: 'CCO_ESCALATE', rationale: R },
      as('REGISTERED_PRINCIPAL_24'),
      { type: 'EXTEND_INTERNAL_REVIEW', rationale: R },
    )
    expect(s.hold.stage).toBe('INITIAL')
    expect(s.last_denial?.reason).toBe('HOLD_EXPIRED_LOCKED')
  })

  it('denies clearing tc_disposition while TC is PENDING and allows it after NOTIFIED', () => {
    const denied = run(
      initialState('C01', { role: 'OPS_ANALYST' }),
      { type: 'CLEAR_GATE', gate_id: 'tc_disposition', rationale: R },
    )
    expect(denied.gates_cleared.tc_disposition).toBeUndefined()
    expect(denied.last_denial?.reason).toBe('GATES_OPEN')

    const allowed = run(
      initialState('C01', { role: 'OPS_ANALYST' }),
      { type: 'NOTIFY_TRUSTED_CONTACT', rationale: R },
      { type: 'CLEAR_GATE', gate_id: 'tc_disposition', rationale: R },
    )
    expect(allowed.gates_cleared.tc_disposition).toBeDefined()
  })
})
