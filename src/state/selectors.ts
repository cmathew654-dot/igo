import type { CaseFixture, CaseState, DenialReason, Posture, ReleaseGate, Role } from '../types'
import { classifyCase, computeObligations } from '../rules/engine'

export const RANK: Record<Role, number> = { OPS_ANALYST: 0, REGISTERED_PRINCIPAL_24: 1, CCO_COMPLIANCE: 2 }
export const SIGNAL_UNAVAILABLE_MESSAGE = 'IDENTITY_SIGNAL_UNAVAILABLE — MANUAL_REVIEW_REQUIRED'

const ACTIVE_STAGES = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION']

export const isExpiredLocked = (s: CaseState): boolean =>
  s.hold.expires_bd !== null && s.scrub_bd > s.hold.expires_bd && s.cco_escalated_bd === null && s.released === null

const signalUnavailable = (s: CaseState) => s.signal === null || s.signal.status === 'TIMEOUT' || s.signal.status === 'UNAVAILABLE'

const statutoryHoldActive = (s: CaseState) =>
  ACTIVE_STAGES.includes(s.hold.stage) && (s.hold.basis.includes('FINRA_2165') || s.hold.basis.includes('CA_WIC_15630_2'))

/** Release posture. Role is NOT checked here: the posture must turn green before a principal signs. */
export function releaseGate(f: CaseFixture, s: CaseState): ReleaseGate {
  const blockers: Array<{ reason: DenialReason; message: string }> = []
  const open = f.gates.filter((g) => !s.gates_cleared[g.id])
  if (s.tampered) blockers.push({ reason: 'TAMPER_DETECTED', message: 'Audit ledger failed verification — release is locked.' })
  if (signalUnavailable(s)) blockers.push({ reason: 'IDENTITY_SIGNAL_UNAVAILABLE', message: SIGNAL_UNAVAILABLE_MESSAGE })
  if (isExpiredLocked(s)) blockers.push({ reason: 'HOLD_EXPIRED_LOCKED', message: 'The statutory hold clock has run out — CCO escalation required.' })
  if (statutoryHoldActive(s) && (open.length > 0 || s.cco_escalated_bd === null))
    blockers.push({ reason: 'GATES_OPEN', message: 'Statutory hold active — every gate must be cleared and the case escalated to the CCO before release.' })
  for (const g of open) blockers.push({ reason: 'GATES_OPEN', message: g.label })
  const principalReviewed = f.gates.some((g) => RANK[g.min_role] >= RANK.REGISTERED_PRINCIPAL_24 && s.gates_cleared[g.id])
  if (s.signal?.risk_band === 'HIGH' && !principalReviewed)
    blockers.push({ reason: 'GATES_OPEN', message: 'High-risk identity signal — principal review required' })
  return { allowed: blockers.length === 0, blockers }
}

export type DeskState =
  | 'INTAKE'
  | 'FAST_PATH_REVIEW'
  | 'MANUAL_HOLD_PENDING'
  | 'HOLD_ACTIVE_INIT'
  | 'HOLD_EXT_INTERNAL'
  | 'HOLD_EXT_AGENCY'
  | 'EXPIRED_LOCKED'
  | 'CLEARED_APPROVED'
  | 'ESCALATED_BLOCKED'

const HOLD_DESK: Partial<Record<CaseState['hold']['stage'], DeskState>> = {
  AGENCY_EXTENSION: 'HOLD_EXT_AGENCY',
  INTERNAL_EXTENSION: 'HOLD_EXT_INTERNAL',
  INITIAL: 'HOLD_ACTIVE_INIT',
}

/** Where the case sits on the desk; first match wins. */
export function deskState(f: CaseFixture, s: CaseState): DeskState {
  if (s.released !== null) return 'CLEARED_APPROVED'
  if (isExpiredLocked(s)) return 'EXPIRED_LOCKED'
  if (s.cco_escalated_bd !== null) return 'ESCALATED_BLOCKED'
  const hold = HOLD_DESK[s.hold.stage]
  if (hold) return hold
  if (s.signal === null) return 'INTAKE'
  const cleanSignal = (s.signal.status === 'OK' || s.signal.status === 'MOCK') && s.signal.risk_band === 'LOW'
  if (classifyCase(f, s.regime) === 'ADULT_65_PLUS_INFO_ONLY' && cleanSignal) return 'FAST_PATH_REVIEW'
  return 'MANUAL_HOLD_PENDING'
}

export function posture(f: CaseFixture, s: CaseState): Posture {
  if (s.tampered) return 'HOLD' // a broken audit chain outranks every other state, including a past release
  if (s.released !== null || releaseGate(f, s).allowed) return 'CLEARED'
  if (signalUnavailable(s) || isExpiredLocked(s) || statutoryHoldActive(s) || s.signal?.risk_band === 'HIGH') return 'HOLD'
  const dueSoon = computeObligations(f, s).some((o) => o.status === 'DUE_SOON')
  const docOpen = f.gates.some((g) => g.kind === 'DOCUMENT' && !s.gates_cleared[g.id])
  return dueSoon || docOpen ? 'WARN' : 'BONE'
}
