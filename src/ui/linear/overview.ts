import type { CaseState, ServicingEventType } from '../../types'
import { CASES } from '../../fixtures/cases'
import { deskState } from '../../state/selectors'
import { usd } from '../../format'
import { CELL_SHORT, gateBucket, usdCompact, type CellAction, type CellState, type ColumnId, type ConveyorBlock, type GateBucket, type MatrixCell, type MatrixColumn, type Telemetry } from '../../desk/model'
import { trailingMultiple } from '../../rules/engine'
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
  if (v.s.tampered) return `Hold ${what}: audit log failed integrity check.`
  if (desk === 'CLEARED_APPROVED') return `Released ${what}.`
  if (desk === 'EXPIRED_LOCKED') return `Hold on ${what} expired; escalate to CCO.`
  if (v.posture === 'CLEARED') return `Clear to release ${what}.`
  if (v.posture === 'HOLD') return `Hold ${what} pending review.`
  if (v.posture === 'WARN') return `Review ${what} before release.`
  return `${what[0].toUpperCase()}${what.slice(1)} in good order.`
}

/** One plain-English sentence explaining what this case actually is, from real fixture facts. */
export function summary(v: View): string {
  const { f } = v
  const ages = f.client.ages.join(' & ')
  const mult = trailingMultiple(f)
  if (f.client.deceased_days_ago !== null) {
    return `${f.client.display_name} (deceased ${f.client.deceased_days_ago} days ago) · ${f.event.counterparty_detail}.`
  }
  if (mult !== null) {
    return `${f.client.display_name} (${ages}, ${f.client.state}) to ${f.event.counterparty} (${f.event.counterparty_detail}) — ${Number(mult.toFixed(1))}× typical ${usd(f.event.trailing_12mo_median_disbursement_usd!)} disbursement.`
  }
  return `${f.client.display_name} (${ages}, ${f.client.state}) · ${f.event.counterparty_detail}.`
}

export interface Chip {
  id: 'status' | 'deadline' | 'aggregate' | 'signal' | 'ledger' | 'tc'
  label: string
  wash: Wash | null // null = a quiet neutral chip
}

export function statusChip(v: View): Chip {
  const desk = deskState(v.f, v.s)
  if (desk === 'EXPIRED_LOCKED') return { id: 'status', label: 'Hold expired', wash: 'error' }
  if (v.posture === 'CLEARED') return { id: 'status', label: desk === 'CLEARED_APPROVED' ? 'Released' : 'Ready to release', wash: 'success' }
  if (v.posture === 'HOLD') {
    const active = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION'].includes(v.s.hold.stage)
    return { id: 'status', label: active ? 'Hold active' : 'Hold recommended', wash: 'error' }
  }
  if (v.posture === 'WARN') return { id: 'status', label: 'Review needed', wash: 'warning' }
  return { id: 'status', label: 'In good order', wash: 'info' }
}

const shortDay = (s: string) => s.replace(/, \d{4}$/, '')

/**
 * Quiet, human-first metadata row under the verdict.
 * Debug/backend status (signal latency, healthy hash chain) lives in Signals and Activity,
 * only surfacing here when something is actually wrong (offline signal or tampered log).
 */
export function chips(v: View, t: Telemetry): Chip[] {
  const sig = v.s.signal
  const tc = v.f.trusted_contact
  const holdRunning = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION'].includes(v.s.hold.stage)
  const out: Chip[] = [statusChip(v)]

  if (holdRunning && v.s.hold.expires_bd !== null) {
    out.push({ id: 'deadline', label: `Hold ends ${shortDay(v.dateOfBd(v.s.hold.expires_bd))}`, wash: null })
  } else if (v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD' && !v.s.released) {
    out.push({ id: 'deadline', label: 'Hold clock not started yet', wash: null })
  }

  if (t.splits) {
    out.push({
      id: 'aggregate',
      label: `${t.splits.count} prior transfers · ${t.splits.account_count} accounts: ${usdCompact(t.splits.aggregate_usd)}`,
      wash: 'warning',
    })
  }

  if (sig && (sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE')) {
    out.push({ id: 'signal', label: 'Identity check offline — manual review', wash: 'error' })
  }

  if (!t.chain_valid) {
    out.push({
      id: 'ledger',
      label: t.broken_seq === null ? 'Audit log tampered' : `Audit log tampered at entry ${t.broken_seq}`,
      wash: 'error',
    })
  }

  if (tc) {
    const first = tc.name.split(' ')[0]
    const status =
      v.s.tc.status === 'PENDING'
        ? `notify within 2 bd of hold`
        : TC_STATUS_LABEL[v.s.tc.status]
    out.push({ id: 'tc', label: `${tc.relationship} ${first} on file · ${status}`, wash: null })
  } else {
    out.push({ id: 'tc', label: 'No trusted contact on file', wash: null })
  }

  return out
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

export const BUCKET_LABEL: Record<GateBucket, string> = {
  HOLD: 'Hold',
  REVIEW: 'Review',
  CLEAR: 'Cleared',
  EXPIRED: 'Expired',
}

// ---------- Overview body: every row is a buildMatrix cell, never a second copy of a rule ----------

export const stateWash = (s: CellState): Wash | null => (s === 'CLEARED' ? 'success' : s === 'BLOCKED' ? 'error' : s === 'DUE' ? 'warning' : null)

export const STATE_PLAIN: Record<CellState, string> = {
  CLEARED: 'Done',
  BLOCKED: 'Needed',
  DUE: 'Open',
  SUPPRESSED: 'Withheld',
  EXEMPT: 'N/A',
  'N/A_REGIME': 'N/A',
}

const cellsOf = (cols: MatrixColumn[], id: ColumnId) => cols.find((c) => c.id === id)?.cells ?? []

export interface CellRow {
  cell: MatrixCell
  label: string // the matrix's short label where it has one
  wash: Wash | null
  quiet: boolean // N/A_REGIME or EXEMPT: shown, never actionable
}
const row = (cell: MatrixCell): CellRow => ({
  cell,
  label: CELL_SHORT[cell.id] ?? cell.label,
  wash: stateWash(cell.state),
  quiet: cell.state === 'N/A_REGIME' || cell.state === 'EXEMPT',
})

/** Requirements checklist: one row per Release Gate cell; the release cell itself is the Approve bar. */
export const checklist = (cols: MatrixColumn[]): CellRow[] => cellsOf(cols, 'release').filter((c) => c.id !== 'approve').map(row)

/** Hold placement + extension actions (all real matrix cells). */
export const clockCells = (cols: MatrixColumn[]): CellRow[] => [...cellsOf(cols, 'hold'), ...cellsOf(cols, 'ext')].map(row)

export interface DeadlineMilestone {
  id: 'placed' | 'notify' | 'initial' | 'extended'
  label: string
  date: string
  bd: number
  done: boolean
  active: boolean
}

export interface DeadlinePlan {
  applicable: boolean
  placed: boolean
  anchorDate: string
  currentBd: number
  bindingBd: number | null
  bindingDate: string | null
  milestones: DeadlineMilestone[]
  extSummary: string
  placeRow: CellRow | null
  nextRows: CellRow[] // contextual actions while a hold is active or expired
}

/** Real calendar deadlines computed from Day 0 (before hold) or placed_bd (after hold). */
export function deadlinePlan(v: View, cols: MatrixColumn[]): DeadlinePlan {
  const { s, rails } = v
  const all = clockCells(cols)
  const applicable = v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD'
  const placed = HOLD_RUNNING.includes(s.hold.stage) && s.hold.placed_bd !== null
  const base = s.hold.placed_bd ?? 0
  const bindingBd = placed ? s.hold.expires_bd : null

  const placeRow =
    all.find((r) => (r.cell.id === 'finra2165_hold_expiry' || r.cell.id === 'ca15630_2_delay_expiry') && r.cell.actions.some((a) => a.label === 'Place hold')) ??
    null

  const nextRows = all.filter((r) => {
    if (r.quiet || !r.cell.actions.length) return false
    if (r.cell.state === 'CLEARED') return false
    if (placed) return !r.cell.actions.some((a) => a.label === 'Place hold')
    return false
  })

  if (!applicable) {
    return {
      applicable: false,
      placed: false,
      anchorDate: v.dateOfBd(0),
      currentBd: s.scrub_bd,
      bindingBd: null,
      bindingDate: null,
      milestones: [],
      extSummary: '',
      placeRow: null,
      nextRows: [],
    }
  }

  const tcName = v.f.trusted_contact ? ` & ${v.f.trusted_contact.relationship.toLowerCase()} ${v.f.trusted_contact.name.split(' ')[0]}` : ''
  const milestones: DeadlineMilestone[] = [
    {
      id: 'placed',
      label: placed ? 'Hold placed' : 'If hold placed',
      date: shortDay(v.dateOfBd(base)),
      bd: base,
      done: placed,
      active: !placed,
    },
    {
      id: 'notify',
      label: `Notify parties${tcName}`,
      date: shortDay(v.dateOfBd(base + 2)),
      bd: base + 2,
      done: s.parties_notified_bd !== null && (!v.f.trusted_contact || s.tc.status !== 'PENDING'),
      active: placed && s.scrub_bd <= base + 2,
    },
    {
      id: 'initial',
      label: 'Initial hold ends (15 bd)',
      date: shortDay(v.dateOfBd(base + 15)),
      bd: base + 15,
      done: placed && s.scrub_bd >= base + 15 && s.released !== null,
      active: placed && s.scrub_bd > base + 2 && s.scrub_bd <= base + 15,
    },
  ]

  const endBd = bindingBd ?? (rails.finra ? base + 55 : base + 25)
  if (placed && bindingBd !== null && bindingBd > base + 15) {
    milestones.push({
      id: 'extended',
      label: bindingBd >= base + 55 ? 'Extended max (55 bd)' : 'Extended hold ends (25 bd)',
      date: shortDay(v.dateOfBd(bindingBd)),
      bd: bindingBd,
      done: s.released !== null,
      active: s.scrub_bd > base + 15 && s.scrub_bd <= bindingBd,
    })
  } else if (!placed) {
    milestones.push({
      id: 'extended',
      label: rails.finra ? 'Max w/ agency ext (55 bd)' : 'Max w/ agency ext (25 bd)',
      date: shortDay(v.dateOfBd(endBd)),
      bd: endBd,
      done: false,
      active: false,
    })
  }

  const extSummary =
    rails.finra && rails.ca
      ? `Extensions: +10 bd internal review to ${v.dateOfBd(base + 25)} (FINRA) · CA delay only extends to ${v.dateOfBd(base + 25)} if APS, law enforcement, or DFPI requests it · FINRA max with agency report: ${v.dateOfBd(base + 55)}.`
      : rails.finra
        ? `Extensions: +10 bd internal review to ${v.dateOfBd(base + 25)} · +30 bd after agency report to ${v.dateOfBd(base + 55)}.`
        : `California RIA rule: no self-extension. Only APS, law enforcement, or DFPI can request an extension to ${v.dateOfBd(base + 25)}.`

  return {
    applicable: true,
    placed,
    anchorDate: v.dateOfBd(base),
    currentBd: s.scrub_bd,
    bindingBd,
    bindingDate: bindingBd !== null ? v.dateOfBd(bindingBd) : null,
    milestones,
    extSummary,
    placeRow,
    nextRows,
  }
}

export interface ApproveBar {
  status: 'blocked' | 'ready' | 'released'
  text: string // '4 steps remaining' · 'Ready to approve' · 'Released · Thu Dec 17, 2026'
  why: string // the release cell's blocker list, '' unless blocked
  label: string
  action: CellAction | null
}
/** The sticky Approve bar, read off the release cell: its blocker count, its state and its approve action. */
export function approveBar(cols: MatrixColumn[], v: View): ApproveBar {
  const cell = cellsOf(cols, 'release').find((c) => c.id === 'approve')!
  const status = cell.state === 'CLEARED' ? 'released' : cell.state === 'BLOCKED' ? 'blocked' : 'ready'
  const n = v.gate.blockers.length || 1
  const text =
    status === 'blocked'
      ? `${n} step${n === 1 ? '' : 's'} remaining`
      : status === 'ready'
        ? 'Ready to approve'
        : v.s.released
          ? `Released · ${v.dateOfBd(v.s.released.sim_bd)}`
          : 'Released'
  return {
    status,
    text,
    why: status === 'blocked' ? cell.why.replace(/^Blocked: /, '') : '',
    label: NOUN[v.f.event.type] === 'wire' ? 'Approve Wire' : v.f.release_label,
    action: cell.actions.find((a) => a.steps[a.steps.length - 1].type === 'APPROVE_RELEASE') ?? null,
  }
}
