import type { CaseState, ServicingEventType } from '../../types'
import { CASES } from '../../fixtures/cases'
import { deskState, queueBucket, type QueueBucket } from '../../state/selectors'
import { usd } from '../../format'
import { CELL_SHORT, usdCompact, type CellAction, type CellState, type ColumnId, type ConveyorBlock, type MatrixCell, type MatrixColumn, type Telemetry } from '../../desk/model'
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

/** One-line verdict for the Overview title, aligned strictly with queueBucket and available actions. */
export function verdict(v: View): string {
  const what = `${usd(v.f.event.amount_usd)} ${NOUN[v.f.event.type]}`
  const desk = deskState(v.f, v.s)
  if (v.s.tampered) return `Hold ${what}: audit log failed integrity check.`
  if (v.s.rejected) return `Rejected ${what} (exception logged).`
  if (desk === 'CLEARED_APPROVED') return `Approved ${what}.`
  if (desk === 'EXPIRED_LOCKED') return `Hold on ${what} expired; escalate to CCO.`
  if (v.posture === 'CLEARED') return `Ready to approve ${what}.`
  if (v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD') return `Hold ${what} pending review.`
  return `Review ${what} before approval.`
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
  wash: Wash | null
}

/** Verdict chip reads directly from queueBucket (single source of truth across sidebar, header, and Cockpit). */
export function statusChip(v: View): Chip {
  const bucket = queueBucket(v.f, v.s)
  if (bucket === 'REJECTED') return { id: 'status', label: 'Rejected', wash: 'error' }
  if (bucket === 'EXPIRED') return { id: 'status', label: 'Hold expired', wash: 'error' }
  if (bucket === 'CLEAR') return { id: 'status', label: 'Approved', wash: 'success' }
  if (v.posture === 'CLEARED') return { id: 'status', label: 'Ready to approve', wash: 'success' }
  if (bucket === 'HOLD') {
    if (v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD') {
      const active = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION'].includes(v.s.hold.stage)
      return { id: 'status', label: active ? 'Hold active' : 'Hold recommended', wash: 'error' }
    }
    return { id: 'status', label: 'Hold review', wash: 'error' }
  }
  return { id: 'status', label: 'Review needed', wash: 'warning' }
}

const shortDay = (s: string) => s.replace(/, \d{4}$/, '')

/** Quiet, human-first metadata row under the verdict. Only surfaces system health when actually broken. */
export function chips(v: View, t: Telemetry): Chip[] {
  const sig = v.s.signal
  const tc = v.f.trusted_contact
  const holdRunning = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION'].includes(v.s.hold.stage)
  const out: Chip[] = [statusChip(v)]

  if (holdRunning && v.s.hold.expires_bd !== null) {
    out.push({ id: 'deadline', label: `Hold ends ${shortDay(v.dateOfBd(v.s.hold.expires_bd))}`, wash: null })
  } else if (v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD' && !v.s.released && !v.s.rejected) {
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
        ? v.rails.finra
          ? 'notify within 2 bd of hold'
          : 'may notify (optional under CA rule)'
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
  bucket: QueueBucket
  due: string | null
}

const HOLD_RUNNING: Array<CaseState['hold']['stage']> = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION']

/** Sidebar row reads from the exact same queueBucket as the verdict chip and Cockpit tiles. */
export function caseRow(b: ConveyorBlock, s: CaseState): CaseRow {
  const f = CASES[b.case_id]
  const running = HOLD_RUNNING.includes(s.hold.stage) && s.hold.expires_bd !== null
  const bucket = b.bucket
  const tone: ConveyorBlock['tone'] = bucket === 'CLEAR' ? 'ok' : bucket === 'HOLD' || bucket === 'EXPIRED' || bucket === 'REJECTED' ? 'danger' : 'warn'
  return {
    id: b.case_id,
    client: f.client.display_name,
    amount: usdCompact(b.amount_usd),
    tone,
    active: b.active,
    bucket,
    due: running ? derive(s).dateOfBd(s.hold.expires_bd!).replace(/^\w+ /, '').replace(/, \d{4}$/, '') : null,
  }
}

export const BUCKET_LABEL: Record<QueueBucket, string> = {
  HOLD: 'Hold',
  REVIEW: 'Review',
  CLEAR: 'Approved',
  EXPIRED: 'Expired',
  REJECTED: 'Rejected',
}

// ---------- Overview body: every row is a buildMatrix cell, never a second copy of a rule ----------

export const stateWash = (s: CellState): Wash | null =>
  s === 'CLEARED' ? 'success' : s === 'BLOCKED' ? 'error' : s === 'DUE' || s === 'AVAILABLE' ? 'warning' : null

export const STATE_PLAIN: Record<CellState, string> = {
  CLEARED: 'Done',
  BLOCKED: 'Needed',
  DUE: 'Open',
  NOT_STARTED: 'Not started',
  AVAILABLE: 'Available',
  SUPPRESSED: 'Withheld',
  EXEMPT: 'N/A',
  'N/A_REGIME': 'N/A',
}

const cellsOf = (cols: MatrixColumn[], id: ColumnId) => cols.find((c) => c.id === id)?.cells ?? []

export interface CellRow {
  cell: MatrixCell
  label: string
  wash: Wash | null
  quiet: boolean
}
const row = (cell: MatrixCell): CellRow => ({
  cell,
  label: CELL_SHORT[cell.id] ?? cell.label,
  wash: stateWash(cell.state),
  quiet: cell.state === 'N/A_REGIME' || cell.state === 'EXEMPT',
})

/**
 * Requirements checklist: includes human gates, system checks, AND active statutory notices/reports
 * so the reviewer can never approve a wire with unmet statutory duties.
 */
export const checklist = (cols: MatrixColumn[], holdActive = false): CellRow[] => {
  const rel = cellsOf(cols, 'release').filter((c) => c.id !== 'approve')
  const duties = [...cellsOf(cols, 'reporting'), ...cellsOf(cols, 'notice')].filter((c) => {
    if (c.state === 'N/A_REGIME' || c.state === 'EXEMPT') return false
    if (c.id === 'ca15630_2_report_initial') return true
    if (holdActive) return c.id.includes('notify_') || c.id === 'ca15630_2_written_report' && c.state !== 'NOT_STARTED'
    return false
  })
  return [...rel, ...duties].map(row)
}

/** Single shared progress counter used by Overview, Dashboard Queue, and Hover Card. */
export function checkProgress(cols: MatrixColumn[], v: View): { items: CellRow[]; done: number; total: number; needsCco: boolean } {
  const holdActive = HOLD_RUNNING.includes(v.s.hold.stage) && v.s.hold.placed_bd !== null
  const items = checklist(cols, holdActive)
  const needsCco = approveBar(cols, v).needsCco
  const hasCcoRow = needsCco || (v.s.cco_escalated_bd !== null && holdActive)
  const done =
    items.filter((r) => r.cell.state === 'CLEARED' || r.cell.state === 'SUPPRESSED').length +
    (hasCcoRow && !needsCco ? 1 : 0)
  const total = items.length + (hasCcoRow ? 1 : 0)
  return { items, done, total, needsCco }
}

/** Single shared role label for Dashboard Queue and Hover Card. */
export function roleNeeded(bucket: QueueBucket, needsPrincipal: boolean): string {
  if (bucket === 'CLEAR') return 'Complete'
  if (bucket === 'EXPIRED') return 'CCO'
  if (bucket === 'REJECTED') return 'Closed'
  return needsPrincipal ? 'Principal · S24' : 'Ops Analyst'
}

export interface ApproveBar {
  status: 'blocked' | 'ready' | 'released' | 'rejected'
  text: string
  why: string
  label: string
  needsCco: boolean
  action: CellAction | null
}

/** Bottom bar count strictly equals the exact incomplete checklist rows above + CCO escalation if required. */
export function approveBar(cols: MatrixColumn[], v: View): ApproveBar {
  if (v.s.rejected) {
    return {
      status: 'rejected',
      text: `Rejected · ${v.dateOfBd(v.s.rejected.sim_bd)}`,
      why: '',
      label: v.f.release_label,
      needsCco: false,
      action: null,
    }
  }
  const cell = cellsOf(cols, 'release').find((c) => c.id === 'approve')!
  const status = cell.state === 'CLEARED' ? 'released' : cell.state === 'BLOCKED' ? 'blocked' : 'ready'
  const holdActive = HOLD_RUNNING.includes(v.s.hold.stage) && (v.s.hold.basis.includes('FINRA_2165') || v.s.hold.basis.includes('CA_WIC_15630_2'))
  const items = checklist(cols, holdActive)
  const openCount = items.filter((r) => r.cell.state !== 'CLEARED' && r.cell.state !== 'SUPPRESSED').length
  const needsCco = holdActive && v.s.cco_escalated_bd === null
  const remaining = openCount + (needsCco ? 1 : 0)
  const text =
    status === 'blocked'
      ? `${remaining} step${remaining === 1 ? '' : 's'} remaining`
      : status === 'ready'
        ? 'Ready to approve'
        : v.s.released
          ? `Approved · ${v.dateOfBd(v.s.released.sim_bd)}`
          : 'Approved'
  return {
    status,
    text,
    why: status === 'blocked' ? cell.why.replace(/^Blocked: /, '') : '',
    label: v.f.release_label,
    needsCco,
    action: cell.actions.find((a) => a.steps[a.steps.length - 1].type === 'APPROVE_RELEASE') ?? null,
  }
}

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
  closed: boolean
  closedLabel: string | null
  anchorDate: string
  currentBd: number
  bindingBd: number | null
  bindingDate: string | null
  milestones: DeadlineMilestone[]
  extSummary: string
  placeRow: CellRow | null
  nextRows: CellRow[]
}

/** Real calendar deadlines computed from preview date (before hold) or placed_bd (after hold). */
export function deadlinePlan(v: View, cols: MatrixColumn[]): DeadlinePlan {
  const { s, rails } = v
  const all = clockCells(cols)
  const applicable = v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD'
  const closed = !!(s.rejected || s.released)
  const closedLabel = s.rejected
    ? `Request rejected on ${v.dateOfBd(s.rejected.sim_bd)}. No hold clock is running.`
    : s.released
      ? `Request approved on ${v.dateOfBd(s.released.sim_bd)}. No hold clock is running.`
      : null
  const placed = !closed && HOLD_RUNNING.includes(s.hold.stage) && s.hold.placed_bd !== null
  const base = placed ? s.hold.placed_bd! : s.scrub_bd
  const bindingBd = placed ? s.hold.expires_bd : null

  const placeRow = closed
    ? null
    : all.find((r) => (r.cell.id === 'finra2165_hold_expiry' || r.cell.id === 'ca15630_2_delay_expiry') && r.cell.actions.some((a) => a.label === 'Place hold')) ??
      null

  const nextRows = closed
    ? []
    : all.filter((r) => {
        if (r.quiet || !r.cell.actions.length) return false
        if (r.cell.state === 'CLEARED') return false
        if (placed) return !r.cell.actions.some((a) => a.label === 'Place hold')
        return false
      })

  if (!applicable || closed) {
    return {
      applicable,
      placed: false,
      closed,
      closedLabel,
      anchorDate: v.dateOfBd(s.scrub_bd),
      currentBd: s.scrub_bd,
      bindingBd: null,
      bindingDate: null,
      milestones: [],
      extSummary: '',
      placeRow: null,
      nextRows: [],
    }
  }

  const tcFirst = v.f.trusted_contact ? v.f.trusted_contact.name.split(' ')[0] : null
  const notifyLabel =
    rails.finra && rails.ca
      ? `Notify parties, APS/LE/DFPI${tcFirst ? ` & ${tcFirst}` : ''}`
      : rails.ca
        ? 'Notify parties, APS, law enforcement & DFPI'
        : `Notify parties${tcFirst ? ` & ${v.f.trusted_contact!.relationship.toLowerCase()} ${tcFirst}` : ''}`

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
      label: notifyLabel,
      date: shortDay(v.dateOfBd(base + 2)),
      bd: base + 2,
      done: s.parties_notified_bd !== null && (!rails.finra || !v.f.trusted_contact || s.tc.status !== 'PENDING'),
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

  const bindingMaxBd = rails.ca ? base + 25 : base + 55
  const endBd = bindingBd ?? bindingMaxBd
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
      label: rails.finra && rails.ca ? 'Max w/ agency ext (CA 25 bd cap)' : rails.finra ? 'Max w/ agency ext (55 bd)' : 'Max w/ agency ext (25 bd)',
      date: shortDay(v.dateOfBd(endBd)),
      bd: endBd,
      done: false,
      active: false,
    })
  }

  // Show only unapplied extensions; hide summary once none remain.
  const remainingParts: string[] = []
  if (rails.finra && s.hold.stage !== 'INTERNAL_EXTENSION' && s.hold.stage !== 'AGENCY_EXTENSION') {
    remainingParts.push(`+10 bd internal review to ${v.dateOfBd(base + 25)}`)
  }
  if (rails.finra && s.hold.stage !== 'AGENCY_EXTENSION') {
    remainingParts.push(`+30 bd after agency report to ${v.dateOfBd(base + 55)}`)
  }
  if (rails.ca && !s.ca_extension_requested_by) {
    remainingParts.push(`CA delay extends to ${v.dateOfBd(base + 25)} only if APS, law enforcement, or DFPI requests it`)
  }
  const extSummary =
    remainingParts.length === 0
      ? ''
      : rails.finra && rails.ca
        ? `Earliest clock binds. Remaining options: ${remainingParts.join(' · ')}.`
        : rails.finra
          ? `Remaining extensions: ${remainingParts.join(' · ')}.`
          : `California RIA rule: no self-extension. ${remainingParts[0]}.`

  return {
    applicable: true,
    placed,
    closed: false,
    closedLabel: null,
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
