import type { CaseState, ServicingEventType } from '../../types'
import { CASES } from '../../fixtures/cases'
import { deskState } from '../../state/selectors'
import { usd } from '../../format'
import { aggregateLabel, gateBucket, usdCompact, type ConveyorBlock, type GateBucket, type Telemetry } from '../../desk/model'
import { TC_STATUS_LABEL } from '../labels'
import { derive, type View } from '../view'

export type Wash = 'success' | 'info' | 'warning' | 'error'

const NOUN: Record<ServicingEventType, string> = {
  THIRD_PARTY_WIRE: 'wire',
  FIRST_PARTY_ESCROW_WIRE: 'wire',
  ESTATE_DISTRIBUTION_REQUEST: 'estate distribution',
  FULL_ACAT_OUT: 'ACAT transfer',
}

/** One-line verdict for the Overview title, e.g. 'Hold $185,000 wire pending review.' */
export function verdict(v: View): string {
  const what = `${usd(v.f.event.amount_usd)} ${NOUN[v.f.event.type]}`
  const desk = deskState(v.f, v.s)
  if (v.s.tampered) return `Hold ${what}: audit ledger failed verification.`
  if (desk === 'CLEARED_APPROVED') return `Released ${what}.`
  if (desk === 'EXPIRED_LOCKED') return `Hold on ${what} expired; CCO escalation required.`
  if (v.posture === 'CLEARED') return `Clear to release ${what}.`
  if (v.posture === 'HOLD') return `Hold ${what} pending review.`
  if (v.posture === 'WARN') return `Review ${what} before release.`
  return `${what[0].toUpperCase()}${what.slice(1)} in good order.`
}

export interface Chip {
  id: 'status' | 'deadline' | 'aggregate' | 'signal' | 'ledger' | 'tc'
  label: string
  wash: Wash | null // null = a quiet neutral chip
}

export function statusChip(v: View): Chip {
  const desk = deskState(v.f, v.s)
  if (desk === 'EXPIRED_LOCKED') return { id: 'status', label: 'Expired', wash: 'error' }
  if (v.posture === 'CLEARED') return { id: 'status', label: desk === 'CLEARED_APPROVED' ? 'Released' : 'Clear to release', wash: 'success' }
  if (v.posture === 'HOLD') return { id: 'status', label: 'Hold', wash: 'error' }
  if (v.posture === 'WARN') return { id: 'status', label: 'Review', wash: 'warning' }
  return { id: 'status', label: 'In good order', wash: 'info' }
}

/** The inline metadata row under the verdict: status · deadline · aggregate · signal · ledger · trusted contact. */
export function chips(v: View, t: Telemetry): Chip[] {
  const agg = aggregateLabel(t)
  const sig = v.s.signal
  const tc = v.f.trusted_contact
  return [
    statusChip(v),
    { id: 'deadline', label: t.next_deadline === 'None' ? 'No deadline' : `Due ${t.next_deadline}`, wash: null },
    { id: 'aggregate', label: [agg.prior, agg.sim, '·', agg.req].filter(Boolean).join(' '), wash: null },
    !sig
      ? { id: 'signal', label: 'Signal pending', wash: null }
      : sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE'
        ? { id: 'signal', label: sig.status, wash: 'error' }
        : { id: 'signal', label: `${sig.status} ${sig.latency_ms}ms`, wash: sig.risk_band === 'HIGH' ? 'warning' : 'info' },
    t.chain_valid
      ? { id: 'ledger', label: 'Ledger Valid', wash: 'success' }
      : { id: 'ledger', label: t.broken_seq === null ? 'Ledger BROKEN' : `Ledger BROKEN at ${t.broken_seq}`, wash: 'error' },
    { id: 'tc', label: tc ? `Trusted Contact · ${tc.relationship} · ${TC_STATUS_LABEL[v.s.tc.status]}` : 'No Trusted Contact', wash: null },
  ]
}

export interface CaseRow {
  id: ConveyorBlock['case_id']
  client: string
  amount: string
  tone: ConveyorBlock['tone']
  active: boolean
  bucket: GateBucket
  due: string | null // binding hold date, only while a hold is running
}

const HOLD_RUNNING: Array<CaseState['hold']['stage']> = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION']

/** Sidebar row for one case, from the same conveyor block the cockpit draws. */
export function caseRow(b: ConveyorBlock, s: CaseState): CaseRow {
  const running = HOLD_RUNNING.includes(s.hold.stage) && s.hold.expires_bd !== null
  return {
    id: b.case_id,
    client: CASES[b.case_id].client.display_name,
    amount: usdCompact(b.amount_usd),
    tone: b.tone,
    active: b.active,
    bucket: gateBucket(b.desk),
    // 'Thu Dec 17, 2026' -> 'Dec 17': the row has room for month and day only
    due: running ? derive(s).dateOfBd(s.hold.expires_bd!).replace(/^\w+ /, '').replace(/, \d{4}$/, '') : null,
  }
}
