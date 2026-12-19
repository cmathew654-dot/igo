import type { Agency, CaseFixture, CaseState, DenialReason, Obligation, ReviewerAction, RuleId } from '../types'
import type { View } from '../ui/view'
import type { FlowGraph, FlowLink, FlowNode, FlowTone } from './flow/types'
import { DEFAULT_RATIONALE, reducer } from '../state/reducer'
import { deskState, isExpiredLocked, releaseGate, type DeskState } from '../state/selectors'
import { STATUTES } from '../rules/statutes'
import { structuringAggregate, trailingMultiple } from '../rules/engine'
import { formatDateInt, usd } from '../format'
import { GATE_KIND_LABEL } from '../ui/labels'

// ---------- Action dry-run ----------

export type CheckResult = { ok: true } | { ok: false; reason: DenialReason; message: string }

/** Dry-runs the real reducer; the reducer's own outcome is the single source of truth for a button. */
export function checkAction(s: CaseState, action: ReviewerAction): CheckResult {
  const next = reducer(s, action)
  const last = next.log[next.log.length - 1]
  if (last.outcome === 'APPLIED' || !next.last_denial) return { ok: true }
  return { ok: false, reason: next.last_denial.reason, message: next.last_denial.message }
}

/** Steps run in order against the state each earlier step leaves behind. */
export function checkSteps(s: CaseState, steps: ReviewerAction[]): CheckResult {
  let cur = s
  for (const a of steps) {
    const r = checkAction(cur, a)
    if (!r.ok) return r
    cur = reducer(cur, a)
  }
  return { ok: true }
}

type Body<T extends ReviewerAction['type']> = Omit<Extract<ReviewerAction, { type: T }>, 'rationale'>
const act = <T extends Exclude<ReviewerAction['type'], 'SUPPRESS_TC_NOTICE'>>(body: { type: T } & Body<T>): ReviewerAction =>
  ({ ...body, rationale: DEFAULT_RATIONALE[body.type] }) as ReviewerAction

// ---------- Matrix ----------

export type CellState = 'BLOCKED' | 'EXEMPT' | 'DUE' | 'SUPPRESSED' | 'CLEARED' | 'N/A_REGIME'
export type ColumnId = 'trigger' | 'notice' | 'hold' | 'ext' | 'reporting' | 'release'
export interface CellAction {
  label: string
  steps: ReviewerAction[]
  typedRationale?: true
}
export interface MatrixCell {
  id: string
  column: ColumnId
  rule_id: RuleId | 'GATE' | 'SIGNAL' | 'CHAIN' | 'RELEASE'
  label: string
  state: CellState
  sub: string
  why: string
  citation: string
  required: string
  slice: Record<string, unknown>
  actions: CellAction[]
}
export interface MatrixColumn {
  id: ColumnId
  title: string
  cells: MatrixCell[]
}

export const RULE_SHORT: Record<RuleId, string> = {
  FINRA_2165: 'FINRA 2165',
  FINRA_4512: 'FINRA 4512',
  FINRA_4511_SEA_17A4: 'FINRA 4511 · 17a-4',
  CA_WIC_15630_2: 'CA 15630.2',
  CA_WIC_15630_1: 'CA 15630.1 · SOC 342',
  SEC_REG_S_ID: 'Reg S-ID',
  FIRM_ESTATE_PROCEDURE: 'Firm estate procedure',
  FIRM_ATO_PROCEDURE: 'Firm ATO procedure',
}

const AGENCY_LABEL: Record<Agency, string> = { APS: 'APS', LAW_ENFORCEMENT: 'law enforcement', DFPI: 'DFPI', COURT: 'court' }
const ACTIVE = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION']
const SOC342_WHY = 'Not applicable: covers banks and credit unions only; broker-dealers and investment advisers report under § 15630.2(b).'

/** "Mon Dec 21" */
const shortDate = (d: number) => formatDateInt(d).split(',')[0]

const railOn = (v: View, rule: RuleId): boolean => {
  const { finra, ca } = v.rails
  if (rule === 'CA_WIC_15630_1') return false
  if (rule === 'FINRA_2165' || rule === 'FINRA_4512' || rule === 'FINRA_4511_SEA_17A4') return finra
  if (rule === 'CA_WIC_15630_2') return ca
  return true
}
const reasonOf = (v: View, rule: RuleId) => v.determinations.find((d) => d.rule_id === rule)?.reason ?? ''

/** A cell whose state comes from the rail, then the rule determination, then (optionally) an obligation. */
function base(v: View, column: ColumnId, id: string, rule: RuleId, label: string): MatrixCell | null {
  if (!railOn(v, rule))
    return { id, column, rule_id: rule, label, state: 'N/A_REGIME', sub: rule === 'CA_WIC_15630_1' ? 'banks and CUs only' : 'not in this regime', why: rule === 'CA_WIC_15630_1' ? SOC342_WHY : reasonOf(v, rule), citation: STATUTES[rule].citation, required: 'Nothing: this rule does not apply in the selected regime.', slice: { regime: v.s.regime, rails: v.rails }, actions: [] }
  return null
}

function exempt(v: View, column: ColumnId, id: string, rule: RuleId, label: string, why = reasonOf(v, rule)): MatrixCell {
  return { id, column, rule_id: rule, label, state: 'EXEMPT', sub: 'does not apply', why, citation: STATUTES[rule].citation, required: 'Nothing: the rule does not reach this case.', slice: { case_class: v.cls }, actions: [] }
}

function fromObligation(v: View, column: ColumnId, id: string, o: Obligation, label: string, actions: CellAction[], slice: Record<string, unknown>): MatrixCell {
  let state: CellState
  let sub: string
  switch (o.status) {
    case 'MET': state = 'CLEARED'; sub = 'met'; break
    case 'SUPPRESSED': state = 'SUPPRESSED'; sub = 'suppressed'; break
    case 'EXPIRED': state = 'BLOCKED'; sub = `expired ${o.due_date === null ? '' : shortDate(o.due_date)}`.trim(); break
    case 'NOT_TRIGGERED': state = 'DUE'; sub = o.anchor === 'REPORT' ? 'after first report' : 'after hold'; break
    default: state = 'DUE'; sub = o.due_date === null ? 'due' : shortDate(o.due_date)
  }
  return {
    id, column, rule_id: o.rule_id, label, state, sub,
    why: reasonOf(v, o.rule_id),
    citation: o.citation,
    required: o.label,
    slice: { status: o.status, due_bd: o.due_bd, scrub_bd: v.s.scrub_bd, ...slice },
    actions,
  }
}

/** Catalog cell: rail off → N/A_REGIME, no obligation → EXEMPT, else obligation status. */
function oblCell(v: View, column: ColumnId, id: string, rule: RuleId, label: string, actions: CellAction[], slice: Record<string, unknown>, exemptWhy?: string): MatrixCell {
  const na = base(v, column, id, rule, label)
  if (na) return na
  const o = v.obligations.find((x) => x.id === id)
  if (!o) return exempt(v, column, id, rule, label, exemptWhy)
  return fromObligation(v, column, id, o, label, actions, slice)
}

const asPrincipal = (s: CaseState): CaseState => (s.role === 'OPS_ANALYST' ? { ...s, role: 'REGISTERED_PRINCIPAL_24' } : s)

/** Extension cell state comes from the reducer dry-run, judged as a principal so the cell shows the rule, not the viewer's role. */
function extCell(v: View, id: string, rule: RuleId, label: string, taken: boolean, action: CellAction, required: string, slice: Record<string, unknown>): MatrixCell {
  const na = base(v, 'ext', id, rule, label)
  if (na) return na
  if (v.cls !== 'SPECIFIED_ADULT_EXPLOITATION_HOLD') return exempt(v, 'ext', id, rule, label)
  const cell: MatrixCell = { id, column: 'ext', rule_id: rule, label, state: 'CLEARED', sub: 'taken', why: reasonOf(v, rule), citation: STATUTES[rule].citation, required, slice: { hold_stage: v.s.hold.stage, expires_bd: v.s.hold.expires_bd, ...slice }, actions: [action] }
  if (taken) return cell
  const r = checkSteps(asPrincipal(v.s), action.steps)
  if (r.ok) return { ...cell, state: 'DUE', sub: 'available' }
  if (r.reason === 'NO_ACTIVE_HOLD') return { ...cell, state: 'DUE', sub: 'after hold' }
  return { ...cell, state: 'BLOCKED', sub: r.message, slice: { ...cell.slice, denial: r.reason } }
}

export function buildMatrix(v: View, chainOk: boolean): MatrixColumn[] {
  const { s, f } = v
  const finraBasis = v.rails.finra

  // Trigger
  const trigger: MatrixCell[] = v.determinations.map((d) => {
    const id = `trig-${d.rule_id}`
    const label = RULE_SHORT[d.rule_id]
    const na = base(v, 'trigger', id, d.rule_id, label)
    if (na) return na
    if (!d.applies) return exempt(v, 'trigger', id, d.rule_id, label, d.reason)
    const acked = s.rules_acked.includes(d.rule_id)
    return {
      id, column: 'trigger', rule_id: d.rule_id, label,
      state: acked ? 'CLEARED' : 'DUE',
      sub: acked ? 'acknowledged' : 'fired · needs ack',
      why: d.reason,
      citation: STATUTES[d.rule_id].citation,
      required: 'Read the rule and acknowledge that it applies to this request.',
      slice: { applies: d.applies, acked, case_class: v.cls },
      actions: [{ label: 'Acknowledge', steps: [act({ type: 'ACK_RULE', rule_id: d.rule_id })] }],
    }
  })

  // Notice
  const logged = new Set(s.agency_reports.map((r) => r.agency))
  const missing = (['APS', 'LAW_ENFORCEMENT', 'DFPI'] as Agency[]).filter((a) => !logged.has(a))
  const notifyParties: CellAction = { label: 'Notify parties', steps: [act({ type: 'NOTIFY_AUTHORIZED_PARTIES' })] }
  const notice = [
    oblCell(v, 'notice', 'finra2165_notify_parties', 'FINRA_2165', '2165 · notify parties', [notifyParties], { parties_notified_bd: s.parties_notified_bd, hold_stage: s.hold.stage }),
    oblCell(
      v, 'notice', 'finra2165_notify_tc', 'FINRA_2165', '2165 · notify Trusted Contact',
      [
        { label: 'Notify TC', steps: [act({ type: 'NOTIFY_TRUSTED_CONTACT' })] },
        { label: 'Suppress TC', steps: [{ type: 'SUPPRESS_TC_NOTICE', rationale: '' }], typedRationale: true },
      ],
      { tc: s.tc, trusted_contact: f.trusted_contact },
      v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD' ? 'No Trusted Contact is on file, so there is no Trusted Contact notice.' : undefined,
    ),
    oblCell(v, 'notice', 'ca15630_2_notify_parties', 'CA_WIC_15630_2', '15630.2 · notify parties', [notifyParties], { parties_notified_bd: s.parties_notified_bd, hold_stage: s.hold.stage }),
    oblCell(
      v, 'notice', 'ca15630_2_notify_agencies', 'CA_WIC_15630_2', '15630.2 · notify agencies',
      missing.map((a) => ({ label: `Log ${AGENCY_LABEL[a]} report`, steps: [act({ type: 'LOG_AGENCY_REPORT', agency: a })] })),
      { agency_reports: s.agency_reports },
    ),
  ]

  // Hold
  const holdActions = (o: Obligation | undefined): CellAction[] =>
    o?.status === 'NOT_TRIGGERED'
      ? [{ label: 'Place hold', steps: [act({ type: 'PLACE_HOLD' })] }]
      : o?.status === 'EXPIRED'
        ? [{ label: 'Escalate to CCO', steps: [act({ type: 'CCO_ESCALATE' })] }]
        : []
  const ob = (id: string) => v.obligations.find((o) => o.id === id)
  const holdSlice = { hold: s.hold, cco_escalated_bd: s.cco_escalated_bd }
  const hold = [
    oblCell(v, 'hold', 'finra2165_hold_expiry', 'FINRA_2165', '2165 hold · T+15', holdActions(ob('finra2165_hold_expiry')), holdSlice),
    oblCell(v, 'hold', 'ca15630_2_delay_expiry', 'CA_WIC_15630_2', '15630.2 delay · T+15', holdActions(ob('ca15630_2_delay_expiry')), { ...holdSlice, ca_extension_requested_by: s.ca_extension_requested_by }),
  ]
  if (v.cls === 'NON_2165_ESTATE_HOLD' || v.cls === 'ATO_FRAUD_OPS_HOLD') {
    const estate = v.cls === 'NON_2165_ESTATE_HOLD'
    const rule: RuleId = estate ? 'FIRM_ESTATE_PROCEDURE' : 'FIRM_ATO_PROCEDURE'
    const pool = estate ? f.gates.filter((g) => g.kind === 'DOCUMENT') : f.gates
    const open = pool.filter((g) => !s.gates_cleared[g.id])
    const done = s.released !== null || f.gates.every((g) => s.gates_cleared[g.id])
    hold.push({
      id: estate ? 'firm-estate-hold' : 'firm-ato-hold',
      column: 'hold',
      rule_id: rule,
      label: estate ? 'Firm estate hold' : 'Firm ATO hold',
      state: done ? 'CLEARED' : 'DUE',
      sub: done ? 'all cleared' : `${open.length} of ${pool.length} ${estate ? 'docs missing' : 'checks open'}`,
      why: reasonOf(v, rule),
      citation: STATUTES[rule].citation,
      required: estate ? 'Keep the account frozen until every estate document is on file.' : 'Hold the request until every account-takeover check is cleared.',
      slice: { gates_open: open.map((g) => g.id), released: s.released },
      actions: [],
    })
  }

  // Ext
  const stage = s.hold.stage
  const ext30Steps = [
    ...(logged.has('APS') ? [] : [act({ type: 'LOG_AGENCY_REPORT', agency: 'APS' })]),
    ...(logged.has('DFPI') ? [] : [act({ type: 'LOG_AGENCY_REPORT', agency: 'DFPI' })]),
    act({ type: 'EXTEND_AGENCY_REPORTED' }),
  ]
  const ext = [
    extCell(v, 'ext-internal', 'FINRA_2165', '+10 bd internal review', stage === 'INTERNAL_EXTENSION' || stage === 'AGENCY_EXTENSION',
      { label: '+10 bd', steps: [act({ type: 'EXTEND_INTERNAL_REVIEW' })] },
      'Extend the FINRA 2165 hold by 10 business days after an internal review supports the concern.', { finra: finraBasis }),
    extCell(v, 'ext-agency', 'FINRA_2165', '+30 bd agency reported', stage === 'AGENCY_EXTENSION',
      { label: 'Log APS/DFPI +30 bd', steps: ext30Steps },
      'Report to a state agency, then extend the FINRA 2165 hold by 30 business days.', { agency_reports: s.agency_reports }),
    extCell(v, 'ext-ca', 'CA_WIC_15630_2', 'CA delay extension · agency request', s.ca_extension_requested_by !== null,
      { label: 'Log agency extension request', steps: [act({ type: 'LOG_CA_AGENCY_EXTENSION_REQUEST', agency: 'APS' })] },
      'Only APS, law enforcement or the DFPI can extend the CA delay; log their request.', { ca_extension_requested_by: s.ca_extension_requested_by }),
  ]

  // Reporting
  const reporting = [
    oblCell(v, 'reporting', 'ca15630_2_report_initial', 'CA_WIC_15630_2', '15630.2 · initial report',
      [{ label: 'Log APS report', steps: [act({ type: 'LOG_AGENCY_REPORT', agency: 'APS' })] }], { agency_reports: s.agency_reports }),
    oblCell(v, 'reporting', 'ca15630_2_written_report', 'CA_WIC_15630_2', '15630.2 · written report · 2 working days',
      [{ label: 'File written report', steps: [act({ type: 'FILE_WRITTEN_REPORT' })] }], { written_report_filed_bd: s.written_report_filed_bd, first_report: s.agency_reports[0] ?? null }),
  ]
  const esc = ob('escalation_agency_report')
  if (esc)
    reporting.push(fromObligation(v, 'reporting', esc.id, esc, 'Escalation · agency report',
      [{ label: 'Log APS report', steps: [act({ type: 'LOG_AGENCY_REPORT', agency: 'APS' })] }], { tc: s.tc, agency_reports: s.agency_reports }))
  reporting.push(base(v, 'reporting', 'rep-soc342', 'CA_WIC_15630_1', RULE_SHORT.CA_WIC_15630_1) as MatrixCell)

  // Release Gate
  const primaryRule: RuleId = v.determinations.find((d) => d.applies)?.rule_id ?? 'FINRA_4511_SEA_17A4'
  const release: MatrixCell[] = f.gates.map((g) => {
    const cleared = s.gates_cleared[g.id]
    const verb = { CALLBACK: 'Log Callback', DOCUMENT: 'Mark on file', ATTESTATION: 'Attest', REVIEW: 'Record review' }[g.kind]
    return {
      id: `gate-${g.id}`, column: 'release', rule_id: 'GATE', label: g.label,
      state: cleared ? 'CLEARED' : 'BLOCKED',
      sub: cleared ? `cleared bd ${cleared.sim_bd}` : `${GATE_KIND_LABEL[g.kind]} · open`,
      why: `Release gate for this case; the lowest role that can clear it is ${g.min_role}.`,
      citation: STATUTES[primaryRule].citation,
      required: g.label,
      slice: { gate: g, cleared: cleared ?? null },
      actions: [{ label: verb, steps: [act({ type: 'CLEAR_GATE', gate_id: g.id })] }],
    }
  })
  const sig = s.signal
  const offline = sig !== null && (sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE')
  release.push({
    id: 'signal', column: 'release', rule_id: 'SIGNAL',
    label: offline ? 'SIGNAL_OFFLINE' : 'Identity signal',
    state: offline ? 'BLOCKED' : sig === null ? 'DUE' : 'CLEARED',
    sub: offline ? `${sig.status} · ${sig.latency_ms} ms` : sig === null ? 'awaiting' : `${sig.risk_band} · ${sig.latency_ms} ms`,
    why: offline ? 'The identity signal did not return; release needs manual review.' : 'The identity signal must return before release.',
    citation: STATUTES.SEC_REG_S_ID.citation,
    required: offline ? 'Manual review: the identity signal is unavailable.' : sig === null ? 'Wait for the identity signal.' : 'None: the signal returned.',
    slice: sig ? { ...sig } : { signal: null },
    actions: [],
  })
  release.push({
    id: 'chain', column: 'release', rule_id: 'CHAIN', label: 'Ledger chain',
    state: chainOk ? 'CLEARED' : 'BLOCKED',
    sub: chainOk ? 'verified' : 'broken',
    why: chainOk ? 'Every ledger entry hashes to the next.' : 'The audit ledger failed hash verification.',
    citation: STATUTES.FINRA_4511_SEA_17A4.citation,
    required: chainOk ? 'None.' : 'Investigate the ledger break; release stays locked.',
    slice: { chain_ok: chainOk, tampered: s.tampered, entries: s.log.length },
    actions: [],
  })
  const blockers = v.gate.blockers.map((b) => b.message)
  if (!chainOk && !s.tampered) blockers.unshift('Audit ledger failed verification — release is locked.')
  const actions: CellAction[] = [{ label: 'Approve', steps: [act({ type: 'APPROVE_RELEASE' })] }]
  if (s.cco_escalated_bd === null && ACTIVE.includes(s.hold.stage)) actions.unshift({ label: 'Escalate to CCO', steps: [act({ type: 'CCO_ESCALATE' })] })
  release.push({
    id: 'approve', column: 'release', rule_id: 'RELEASE', label: f.release_label,
    state: s.released ? 'CLEARED' : blockers.length ? 'BLOCKED' : 'DUE',
    sub: s.released ? `released bd ${s.released.sim_bd}` : blockers.length ? `${blockers.length} blocker${blockers.length > 1 ? 's' : ''}` : 'ready',
    why: s.released ? 'Released.' : blockers.length ? `Blocked: ${blockers.join(' · ')}` : 'Every release blocker is clear; a principal who cleared no gate may approve.',
    citation: STATUTES.FINRA_4511_SEA_17A4.citation,
    required: blockers.length ? 'Clear every blocker, then a principal approves.' : 'A principal who cleared no gate approves the release.',
    slice: { blockers: v.gate.blockers, chain_ok: chainOk, released: s.released, expired_locked: isExpiredLocked(s) },
    actions,
  })

  const quiet = (c: MatrixCell): MatrixCell => (c.state === 'DUE' || c.state === 'BLOCKED' ? c : { ...c, actions: [] })
  const cols: Array<[ColumnId, string, MatrixCell[]]> = [
    ['trigger', 'Trigger', trigger],
    ['notice', 'Notice (T+2)', notice],
    ['hold', 'Hold (T+15)', hold],
    ['ext', 'Ext (+10/+30)', ext],
    ['reporting', 'Reporting', reporting],
    ['release', 'Release Gate', release],
  ]
  return cols.map(([id, title, cells]) => ({ id, title, cells: cells.map(quiet) }))
}

// ---------- Flow graph ----------

const signalTone = (s: CaseState): FlowTone => {
  const sig = s.signal
  if (!sig || sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE') return 'warn'
  return sig.risk_band === 'HIGH' ? 'danger' : sig.risk_band === 'LOW' ? 'ok' : 'warn'
}

function deltaSummary(f: CaseFixture): string {
  const changed = f.delta.filter((d) => d.changed)
  if (!changed.length) return 'No contact changes'
  const timed = changed.filter((d) => d.changed_hours_ago !== null)
  const rows = timed.length ? timed : changed
  const names = rows.map((d, i) => {
    const n = d.field.replace(/ on file$/, '')
    return i === 0 ? n : n.toLowerCase()
  })
  const hours = timed.map((d) => `${d.changed_hours_ago}h`)
  return `${names.join(' + ')} changed${hours.length ? ` ${hours.join(' / ')}` : ''}`
}

const link = (id: string, from: string, to: string, tone: FlowTone, weight: number, label: string): FlowLink => ({ id, from, to, tone, weight, label, anomaly: tone !== 'ok' })

export function buildFlowGraph(f: CaseFixture, s: CaseState): FlowGraph {
  const sigTone = signalTone(s)
  const gate = releaseGate(f, s)
  const multiple = trailingMultiple(f)
  const changed = f.delta.filter((d) => d.changed)
  const deltaTone: FlowTone = changed.some((d) => d.severity === 'HOLD') ? 'danger' : changed.some((d) => d.severity === 'WARN') ? 'warn' : 'ok'
  const tcTone: FlowTone =
    s.tc.status === 'SUPPRESSED' || s.signal?.trusted_contact_risk_overlap === true ? 'danger' : s.tc.status === 'NOTIFIED' ? 'ok' : 'warn'
  const moneyTone: FlowTone =
    s.released !== null ? 'ok' : gate.blockers.length > 0 && ((multiple ?? 0) >= 3 || s.signal?.beneficiary_entity_match === false) ? 'danger' : 'warn'

  const c = f.client
  const nodes: FlowNode[] = [
    { id: 'client', kind: 'client', label: `${c.display_name}, ${c.ages.join(' / ')}`, sub: c.deceased_days_ago !== null ? `deceased ${c.deceased_days_ago}d ago` : c.profile_note, x: 0, y: 0, tone: sigTone },
    { id: 'delta', kind: 'delta', label: deltaSummary(f), sub: `${changed.length} of ${f.delta.length} fields changed`, x: 1, y: 0, tone: deltaTone },
  ]
  const links: FlowLink[] = [link('client-delta', 'client', 'delta', sigTone, 1, s.signal ? `Signal ${s.signal.risk_band}` : 'Signal pending')]
  let moneyFrom = 'delta'
  if (f.trusted_contact) {
    const tc = f.trusted_contact
    nodes.push({ id: 'tc', kind: 'trusted_contact', label: tc.name, sub: `${tc.relationship} · on file ${tc.on_file_year}`, x: 2, y: 0.6, tone: tcTone })
    links.push(link('delta-tc', 'delta', 'tc', tcTone, 1, `TC notice ${s.tc.status.toLowerCase()}`))
    moneyFrom = 'tc'
  }
  nodes.push({ id: 'dest', kind: 'destination', label: f.event.counterparty, sub: f.event.counterparty_detail, x: 3, y: 0, tone: moneyTone })

  const agg = structuringAggregate(f, s)
  const median = f.event.trailing_12mo_median_disbursement_usd
  if (agg) {
    for (let i = 1; i <= agg.count; i++)
      links.push(link(`money-${i}`, moneyFrom, 'dest', moneyTone, median ? agg.each_usd / median : 1, `${usd(agg.each_usd)} · ${i}/${agg.count}`))
  } else {
    links.push(link('money', moneyFrom, 'dest', moneyTone, multiple ?? 1, multiple ? `${usd(f.event.amount_usd)} · ${fmtMultiple(multiple)}` : usd(f.event.amount_usd)))
  }
  return { nodes, links }
}

/** Break opportunities after underscores so state tokens wrap at a word, not mid-letter. */
export const tokenParts = (s: string) => s.split(/(?<=_)/)

export const fmtMultiple = (m: number) => `${Number(m.toFixed(1))}×`

// ---------- Conveyor ----------

export type BlockTone = 'danger' | 'warn' | 'ok'
export interface ConveyorBlock {
  case_id: CaseFixture['id']
  index: number
  title: string
  amount_usd: number
  multiple: number | null
  desk: DeskState
  side: 'pending' | 'cleared'
  tone: BlockTone
  active: boolean
}

export function buildConveyor(items: Array<{ f: CaseFixture; s: CaseState }>, activeId: string): ConveyorBlock[] {
  return items.map(({ f, s }) => {
    const desk = deskState(f, s)
    const tone: BlockTone =
      desk === 'CLEARED_APPROVED'
        ? 'ok'
        : desk === 'EXPIRED_LOCKED' || desk === 'ESCALATED_BLOCKED' || desk.startsWith('HOLD_') || s.signal?.risk_band === 'HIGH'
          ? 'danger'
          : desk === 'FAST_PATH_REVIEW'
            ? 'ok'
            : 'warn'
    return {
      case_id: f.id,
      index: f.index,
      title: f.title,
      amount_usd: f.event.amount_usd,
      multiple: trailingMultiple(f),
      desk,
      side: desk === 'CLEARED_APPROVED' ? 'cleared' : 'pending',
      tone,
      active: f.id === activeId,
    }
  })
}

// ---------- Telemetry ----------

export interface Telemetry {
  blocking_gates: number
  rolling_5bd_aggregate_usd: number
  signal_status: string
  latency_ms: number | null
  next_deadline: string
  chain_valid: boolean
  broken_seq: number | null
}

export function buildTelemetry(v: View, chain: { ok: boolean; broken_seq?: number }): Telemetry {
  const agg = structuringAggregate(v.f, v.s)
  const d = v.deadline
  return {
    blocking_gates: v.gate.blockers.length,
    rolling_5bd_aggregate_usd: agg?.aggregate_usd ?? 0,
    signal_status: v.s.signal?.status ?? 'PENDING',
    latency_ms: v.s.signal?.latency_ms ?? null,
    next_deadline: d && d.due_date !== null ? `${formatDateInt(d.due_date)} · 1:00 PM PT` : 'None',
    chain_valid: chain.ok,
    broken_seq: chain.broken_seq ?? null,
  }
}
