import type { AdapterMode, Agency, CaseFixture, CaseState, DenialReason, Obligation, ReviewerAction, RuleId } from '../types'
import type { View } from '../ui/view'
import type { FlowGraph, FlowLink, FlowNode, FlowTone } from './flow/types'
import { reducer } from '../state/reducer'
import { deskState, isExpiredLocked, queueBucket, releaseGate, type DeskState, type QueueBucket } from '../state/selectors'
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

// ---------- Suggested rationale ----------

const EVENT_NOUN: Record<CaseFixture['event']['type'], string> = {
  THIRD_PARTY_WIRE: 'Fedwire',
  ESTATE_DISTRIBUTION_REQUEST: 'estate distribution',
  FULL_ACAT_OUT: 'full ACAT transfer',
  FIRST_PARTY_ESCROW_WIRE: 'escrow wire',
}

/** The case facts a reviewer would cite, strongest first. */
function caseFacts(f: CaseFixture, s: CaseState): string[] {
  const out: string[] = []
  const mult = trailingMultiple(f)
  if (mult) out.push(`${mult.toFixed(1)}× the trailing median`)
  if (f.client.deceased_days_ago !== null) out.push(`owner died ${f.client.deceased_days_ago} days ago`)
  const timed = f.delta.filter((d) => d.changed && d.changed_hours_ago !== null && d.field !== 'Account owner status')
  if (timed.length) {
    const names = timed.map((d) => d.field.replace(/ on file$/, '').toLowerCase())
    out.push(`${names.join(' and ').replace(/ and (?=.* and )/g, ', ')} changed ${timed.map((d) => `${d.changed_hours_ago}h`).join(' / ')} before the request`)
  }
  for (const d of f.delta.filter((x) => x.changed && x.changed_hours_ago === null && x.severity === 'HOLD' && x.field !== 'Wire beneficiary'))
    out.push(`${d.field.toLowerCase()}: ${d.requested} (was ${d.before})`)
  const sig = s.signal
  if (sig?.status === 'UNAVAILABLE' || sig?.status === 'TIMEOUT') out.push('identity signal offline, so no automated clearance')
  else if (sig) {
    const flags = [
      sig.carrier_swap_flag && 'carrier swap flagged',
      sig.sim_swap_indicator && 'SIM swap flagged',
      sig.voip_flag && 'VoIP line',
      sig.device_geo_mismatch && 'device geo mismatch',
      sig.phone_tenure_days !== null && sig.phone_tenure_days < 30 && `phone tenure ${sig.phone_tenure_days} days`,
    ].filter(Boolean) as string[]
    if (flags.length) out.push(flags.join(', '))
    else out.push(`identity signal ${sig.risk_band.toLowerCase()} risk`)
  }
  if (!out.length) out.push(f.red_flags[0].replace(/\.$/, ''))
  return out
}

/** A case-specific reason built from the facts on file. Pure; the reviewer edits or replaces it before it is logged. */
export function suggestRationale(type: ReviewerAction['type'], f: CaseFixture, s: CaseState, x: { gate_id?: string; agency?: Agency; rule_id?: RuleId } = {}): string {
  const where = f.event.counterparty_detail ? ` (${f.event.counterparty_detail})` : ''
  const what = `the ${usd(f.event.amount_usd)} ${EVENT_NOUN[f.event.type]} to ${f.event.counterparty}`
  const who = `${f.client.display_name} (${f.client.ages.join(' / ')}, ${f.client.state})`
  const facts = caseFacts(f, s)
  const top = facts.slice(0, 2).join('; ')
  const agency = x.agency ? AGENCY_LABEL[x.agency] : 'APS'
  const tc = f.trusted_contact
  switch (type) {
    case 'PLACE_HOLD':
      return `Holding ${what}${where}: ${facts.join('; ')}.`
    case 'ACK_RULE':
      return `${x.rule_id ? RULE_SHORT[x.rule_id] : 'Rule'} applies to ${who}: ${top}.`
    case 'CLEAR_GATE': {
      const g = f.gates.find((y) => y.id === x.gate_id)
      return `Done: ${g ? g.label : 'required check'}. Clears one gate on ${what} (${top}).`
    }
    case 'NOTIFY_AUTHORIZED_PARTIES':
      return `Told ${who} and the account parties that ${what} is on hold, citing ${top}.`
    case 'NOTIFY_TRUSTED_CONTACT':
      return tc
        ? `Told ${tc.name} (${tc.relationship.toLowerCase()}, Trusted Contact since ${tc.on_file_year}) that ${what} is on hold.`
        : `No Trusted Contact on file for ${who}; notice for ${what} recorded as not possible.`
    case 'SUPPRESS_TC_NOTICE':
      return tc
        ? `Withholding notice to ${tc.name} (${tc.relationship.toLowerCase()}): ${f.crm_notes[0]?.text ?? top} Possible involvement is not ruled out.`
        : `No Trusted Contact on file for ${who}; nothing to withhold on ${what}.`
    case 'EXTEND_INTERNAL_REVIEW':
      return `Internal review of ${what} still supports the concern (${top}); extending the hold 10 business days.`
    case 'LOG_AGENCY_REPORT':
      return `Reported ${what} for ${who} to ${agency}: ${top}.`
    case 'EXTEND_AGENCY_REPORTED':
      return `${s.agency_reports.map((r) => AGENCY_LABEL[r.agency]).join(' and ') || 'Agency'} report on file for ${what}; extending the hold 30 business days while they investigate.`
    case 'LOG_CA_AGENCY_EXTENSION_REQUEST':
      return `${agency} asked us to keep the CA delay on ${what} in place while it investigates ${who}: ${top}.`
    case 'FILE_WRITTEN_REPORT':
      return `Written follow-up to the phone report on ${who} for ${what}: ${facts.join('; ')}.`
    case 'CCO_ESCALATE':
      return `Escalating ${what} for ${who} to the CCO at day ${s.scrub_bd} (hold ${s.hold.stage.toLowerCase().replace(/_/g, ' ')}): ${top}.`
    case 'REJECT_REQUEST':
      return `Rejecting ${what} for ${who} / taking exception pending client verification: ${top}.`
    case 'APPROVE_RELEASE': {
      const done = f.gates.filter((g) => s.gates_cleared[g.id]).length
      return `Releasing ${what}: ${done}/${f.gates.length} gates cleared (${[...new Set(f.gates.map((g) => GATE_KIND_LABEL[g.kind].toLowerCase()))].join(', ')}); ${facts[facts.length - 1]}.`
    }
  }
}

type Body<T extends ReviewerAction['type']> = Omit<Extract<ReviewerAction, { type: T }>, 'rationale'>
const actor = (f: CaseFixture, s: CaseState) => <T extends ReviewerAction['type']>(body: { type: T } & Body<T>): ReviewerAction =>
  ({ ...body, rationale: suggestRationale(body.type, f, s, body as { gate_id?: string; agency?: Agency; rule_id?: RuleId }) }) as ReviewerAction

/** Steps whose reason must be written by the reviewer: the field starts empty and needs MIN_REASON characters. */
export const KEY_ACTIONS: ReadonlySet<ReviewerAction['type']> = new Set(['PLACE_HOLD', 'EXTEND_INTERNAL_REVIEW', 'EXTEND_AGENCY_REPORTED', 'CCO_ESCALATE', 'SUPPRESS_TC_NOTICE', 'REJECT_REQUEST', 'APPROVE_RELEASE'])
export const MIN_REASON = 20

// ---------- Matrix ----------

export type CellState = 'BLOCKED' | 'EXEMPT' | 'DUE' | 'NOT_STARTED' | 'AVAILABLE' | 'SUPPRESSED' | 'CLEARED' | 'N/A_REGIME'
export type ColumnId = 'trigger' | 'notice' | 'hold' | 'ext' | 'reporting' | 'release'
export interface CellAction {
  label: string
  steps: ReviewerAction[]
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
  due: string | null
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

/** Matrix-cell labels, keyed by cell id: two lines at most in a ~80 px column. The detail bar shows the full label. */
export const CELL_SHORT: Record<string, string> = {
  finra2165_notify_tc: '2165 · Trusted contact',
  ca15630_2_delay_expiry: 'CA 15630.2 · 15 bd',
  'ext-internal': 'Internal ext (+10 bd)',
  'ext-agency': 'Agency ext (+30 bd)',
  'ext-ca': 'CA agency extension',
  ca15630_2_written_report: 'CA written report (2 wd)',
  escalation_agency_report: 'Agency escalation',
  'gate-callback_pre_change_phone': 'Callback · old phone',
  'gate-tc_disposition': 'Trusted contact decision',
  'gate-principal_review_memo': 'Principal review memo',
  'gate-death_certificate': 'Death certificate',
  'gate-letters_testamentary': 'Letters testamentary',
  'gate-beneficiary_claim_form': 'Beneficiary claim',
  'gate-counsel_review_memo': 'Counsel memo',
  'gate-callback_prior_phone': 'Callback · old phone',
  'gate-loa_signature_verification': 'LOA signature',
  'gate-acat_reclaim_desk': 'ACAT reclaim desk',
  'gate-principal_review': 'Principal review',
  'gate-escrow_callback': 'Escrow callback',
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
    case 'NOT_TRIGGERED': state = 'NOT_STARTED'; sub = o.anchor === 'REPORT' ? 'after phone report' : 'starts at hold'; break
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
  // Dual regime: earliest clock binds. If CA cap already prevents FINRA extension from moving expires_bd, disable honestly.
  if (v.s.regime === 'DUAL_REG_BD_CA' && v.s.hold.stage !== 'NONE') {
    const caCapBd = v.s.ca_extension_requested_by ? 25 : 15
    if (id === 'ext-internal' && caCapBd <= 15) {
      return { ...cell, state: 'BLOCKED', sub: 'CA cap binds (15 bd)', actions: [] }
    }
    if (id === 'ext-agency' && caCapBd <= 25) {
      return { ...cell, state: 'BLOCKED', sub: 'CA cap binds (25 bd)', actions: [] }
    }
  }
  const r = checkSteps(asPrincipal(v.s), action.steps)
  if (r.ok) return { ...cell, state: 'AVAILABLE', sub: 'available' }
  if (r.reason === 'NO_ACTIVE_HOLD') return { ...cell, state: 'NOT_STARTED', sub: 'starts at hold' }
  return { ...cell, state: 'BLOCKED', sub: r.message, slice: { ...cell.slice, denial: r.reason } }
}

export function buildMatrix(v: View, chainOk: boolean): MatrixColumn[] {
  const { s, f } = v
  const finraBasis = v.rails.finra
  const act = actor(f, s)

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
        { label: 'Suppress TC', steps: [act({ type: 'SUPPRESS_TC_NOTICE' })] },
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
  const ext30Steps = [act({ type: 'EXTEND_AGENCY_REPORTED' })]
  const ext = [
    extCell(v, 'ext-internal', 'FINRA_2165', '+10 bd internal review', stage === 'INTERNAL_EXTENSION' || stage === 'AGENCY_EXTENSION',
      { label: '+10 bd', steps: [act({ type: 'EXTEND_INTERNAL_REVIEW' })] },
      'Extend the FINRA 2165 hold by 10 business days after an internal review supports the concern.', { finra: finraBasis }),
    extCell(v, 'ext-agency', 'FINRA_2165', '+30 bd agency reported', stage === 'AGENCY_EXTENSION',
      { label: 'Extend +30 bd', steps: ext30Steps },
      'Log an agency report first, then extend the FINRA 2165 hold by 30 business days.', { agency_reports: s.agency_reports }),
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
    label: offline ? 'Identity check offline' : 'Identity check',
    state: offline ? 'BLOCKED' : sig === null ? 'DUE' : 'CLEARED',
    sub: offline ? 'Timed out — manual review' : sig === null ? 'checking…' : `${sig.risk_band.toLowerCase()} risk`,
    why: offline ? 'The identity check did not respond; release requires manual review.' : 'The identity check must finish before release.',
    citation: STATUTES.SEC_REG_S_ID.citation,
    required: offline ? 'Manual review: identity check is unavailable.' : sig === null ? 'Wait for the identity check.' : 'None: identity check completed.',
    slice: sig ? { ...sig } : { signal: null },
    actions: [],
  })
  release.push({
    id: 'chain', column: 'release', rule_id: 'CHAIN', label: 'Audit log',
    state: chainOk ? 'CLEARED' : 'BLOCKED',
    sub: chainOk ? 'intact' : 'tampered',
    why: chainOk ? 'Every audit log entry links cleanly to the next.' : 'The audit log failed integrity verification.',
    citation: STATUTES.FINRA_4511_SEA_17A4.citation,
    required: chainOk ? 'None.' : 'Restore the audit log; release stays locked.',
    slice: { chain_ok: chainOk, tampered: s.tampered, entries: s.log.length },
    actions: [],
  })
  const blockers = v.gate.blockers.map((b) => b.message)
  if (!chainOk && !s.tampered) blockers.unshift('Audit log failed integrity check — release is locked.')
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

  const quiet = (c: MatrixCell): MatrixCell => (c.state === 'DUE' || c.state === 'BLOCKED' || c.state === 'AVAILABLE' || c.state === 'NOT_STARTED' ? c : { ...c, actions: [] })
  const cols: Array<[ColumnId, string, MatrixCell[]]> = [
    ['trigger', 'Rules triggered', trigger],
    ['notice', 'Notices (2 bd)', notice],
    ['hold', 'Initial hold (15 bd)', hold],
    ['ext', 'Extensions', ext],
    ['reporting', 'Agency reports', reporting],
    ['release', 'Release checks', release],
  ]
  // the earliest open obligation date among the column's cells, e.g. 'Mon Dec 21'
  const dueOf = (cells: MatrixCell[]) => {
    const open = v.obligations.filter((o) => o.due_date !== null && o.status !== 'MET' && o.status !== 'SUPPRESSED' && cells.some((c) => c.id === o.id))
    const first = open.sort((a, b) => a.due_date! - b.due_date!)[0]
    return first ? formatDateInt(first.due_date!).replace(/, \d{4}$/, '') : null
  }
  return cols.map(([id, title, cells]) => ({ id, title, due: dueOf(cells), cells: cells.map(quiet) }))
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
  const tenure = s.signal?.phone_tenure_days ?? null
  const entityAge = f.signal_request.counterparty_entity_age_days
  // money runs top-left to bottom-right so the chain spans the panel's height, not one line across it
  // Money flows directly Client → Account changes → Destination; Trusted Contact branches off to the side (zero account authority).
  const hasTc = f.trusted_contact !== null
  const nodes: FlowNode[] = [
    {
      id: 'client', kind: 'client', label: `${c.display_name}, ${c.ages.join(' / ')}`,
      sub: c.deceased_days_ago !== null ? `deceased ${c.deceased_days_ago}d ago` : c.profile_note, x: 0, y: hasTc ? 0.52 : 0.45, tone: sigTone,
      stats: [{ k: 'Age', v: c.ages.join('/') }, { k: 'AUM', v: `$${(c.household_aum_usd / 1e6).toFixed(1)}M` }],
    },
    {
      id: 'delta', kind: 'delta', label: deltaSummary(f), sub: `${changed.length} of ${f.delta.length} fields changed`, x: 1, y: hasTc ? 0.52 : 0.45, tone: deltaTone,
      stats: [{ k: 'Phone', v: tenure === null ? '—' : `${tenure}d` }, { k: 'Changed', v: `${changed.length}/${f.delta.length}` }],
    },
  ]
  const links: FlowLink[] = [link('client-delta', 'client', 'delta', sigTone, 1, s.signal ? `Identity: ${s.signal.risk_band.toLowerCase()} risk` : 'Checking identity…')]
  if (f.trusted_contact) {
    const tc = f.trusted_contact
    nodes.push({
      id: 'tc', kind: 'trusted_contact', label: tc.name, sub: `${tc.relationship} · notice only (no account access)`, x: 2, y: 0.05, tone: tcTone,
      stats: [{ k: 'On file', v: `${Number(f.event.requested_at_utc.slice(0, 4)) - tc.on_file_year}y` }, { k: 'Notice', v: s.tc.status.toLowerCase() }],
    })
    links.push(link('delta-tc', 'delta', 'tc', tcTone, 1, `${tc.relationship} notice ${s.tc.status.toLowerCase()}`))
  }
  nodes.push({
    id: 'dest', kind: 'destination', label: f.event.counterparty, sub: f.event.counterparty_detail, x: hasTc ? 3 : 2, y: hasTc ? 0.72 : 0.45, tone: moneyTone,
    stats: [{ k: 'Entity', v: entityAge === null ? '—' : `${entityAge}d` }, { k: 'Size', v: multiple ? `${fmtMultiple(multiple)} typical` : '—' }],
  })

  // Always show the active request from the client account; overlay simulated prior transfers alongside it (never replacing it).
  const agg = structuringAggregate(f, s)
  const median = f.event.trailing_12mo_median_disbursement_usd
  links.push(link('money', 'client', 'dest', moneyTone, multiple ?? 1, multiple ? `${usd(f.event.amount_usd)} · ${fmtMultiple(multiple)}` : usd(f.event.amount_usd)))
  if (agg) {
    agg.transfers.forEach((tr, idx) =>
      links.push(link(`money-${idx + 1}`, 'client', 'dest', 'warn', median ? tr.amount_usd / median : 1, `${tr.account} · ${tr.rail} · ${usd(tr.amount_usd)}`)),
    )
  }
  return { nodes, links, columns: hasTc ? ['Client', 'Account changes', 'Notified', 'Destination'] : ['Client', 'Account changes', 'Destination'] }
}

/** Break opportunities after underscores so state tokens wrap at a word, not mid-letter. */
export const tokenParts = (s: string) => s.split(/(?<=_)/)

export const fmtMultiple = (m: number) => `${Number(m.toFixed(1))}×`

// ---------- Conveyor ----------

export const DESK_LABEL: Record<DeskState, string> = {
  INTAKE: 'Pending review',
  FAST_PATH_REVIEW: 'Routine review',
  MANUAL_HOLD_PENDING: 'Hold review',
  HOLD_ACTIVE_INIT: 'Hold active',
  HOLD_EXT_INTERNAL: 'Extended (internal)',
  HOLD_EXT_AGENCY: 'Extended (agency)',
  EXPIRED_LOCKED: 'Hold expired',
  CLEARED_APPROVED: 'Approved',
  ESCALATED_BLOCKED: 'Escalated to CCO',
}

export const structuringLabel = (st: NonNullable<CaseFixture['structuring']>) => {
  const accts = new Set(st.transfers.map((t) => t.account)).size
  return `Test cross-account structuring (${st.transfers.length} prior transfers across ${accts} accounts in ${st.window_bd} business days)`
}

export type BlockTone = 'danger' | 'warn' | 'ok'
export interface ConveyorBlock {
  case_id: CaseFixture['id']
  index: number
  title: string
  amount_usd: number
  multiple: number | null
  desk: DeskState
  bucket: QueueBucket
  side: 'pending' | 'cleared'
  tone: BlockTone
  active: boolean
  gates_cleared: number
  gates_total: number
  splits: ReturnType<typeof structuringAggregate>
}

export function buildConveyor(items: Array<{ f: CaseFixture; s: CaseState }>, activeId: string): ConveyorBlock[] {
  return items.map(({ f, s }) => {
    const desk = deskState(f, s)
    const bucket = queueBucket(f, s)
    const tone: BlockTone = bucket === 'CLEAR' ? 'ok' : bucket === 'HOLD' || bucket === 'EXPIRED' ? 'danger' : 'warn'
    return {
      case_id: f.id,
      index: f.index,
      title: f.title,
      amount_usd: f.event.amount_usd,
      multiple: trailingMultiple(f),
      desk,
      bucket,
      side: desk === 'CLEARED_APPROVED' ? 'cleared' : 'pending',
      tone,
      active: f.id === activeId,
      gates_cleared: f.gates.filter((g) => s.gates_cleared[g.id]).length,
      gates_total: f.gates.length,
      splits: structuringAggregate(f, s),
    }
  })
}

// ---------- Telemetry ----------

export interface Telemetry {
  blocking_gates: number
  rolling_5bd_aggregate_usd: number
  signal_status: string
  signal_risk: string
  latency_ms: number | null
  request_usd: number
  splits: ReturnType<typeof structuringAggregate>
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
    signal_risk: v.s.signal?.risk_band ?? 'PENDING',
    latency_ms: v.s.signal?.latency_ms ?? null,
    request_usd: v.f.event.amount_usd,
    splits: agg,
    next_deadline: d && d.due_date !== null ? `${formatDateInt(d.due_date)} · 1:00 PM PT` : 'None',
    chain_valid: chain.ok,
    broken_seq: chain.broken_seq ?? null,
  }
}

// ---------- Analytics row ----------

const compactUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 })
/** $0 · $10K · $185K · $1.42M */
export const usdCompact = (n: number) => compactUsd.format(n)

/** The strip's rolling-aggregate reading, in parts so the simulated share can carry the --sim colour. */
export function aggregateLabel(t: Pick<Telemetry, 'rolling_5bd_aggregate_usd' | 'request_usd' | 'splits'>) {
  return {
    prior: `Prior 5-bd: ${usdCompact(t.rolling_5bd_aggregate_usd)}`,
    sim: t.splits ? `(${t.splits.count} transfers · ${t.splits.account_count} accounts)` : null,
    req: `+${usdCompact(t.request_usd)} today`,
  }
}

export interface OutflowBar {
  id: 'median' | 'request' | 'rolling'
  label: string
  usd: number | null // null = no trailing history on file
  sim: boolean
  frac: number // share of the largest bar, linear
}

/** Trailing median vs the active request vs the rolling 5-bd aggregate, on one linear scale. */
export function outflowBars(f: CaseFixture, s: CaseState) {
  const agg = structuringAggregate(f, s)
  const rows: Omit<OutflowBar, 'frac'>[] = [
    { id: 'median', label: '12-mo median', usd: f.event.trailing_12mo_median_disbursement_usd, sim: false },
    { id: 'request', label: 'Active request', usd: f.event.amount_usd, sim: false },
    { id: 'rolling', label: 'Rolling 5-bd', usd: agg?.aggregate_usd ?? 0, sim: agg !== null },
  ]
  const max = Math.max(...rows.map((r) => r.usd ?? 0))
  return {
    bars: rows.map((r) => ({ ...r, frac: (r.usd ?? 0) / max })),
    multiple: trailingMultiple(f),
    splits: agg,
  }
}

export type GateBucket = QueueBucket
export const gateBucket = (d: DeskState): GateBucket =>
  d === 'CLEARED_APPROVED' ? 'CLEAR' : d === 'EXPIRED_LOCKED' ? 'EXPIRED' : d === 'INTAKE' || d === 'FAST_PATH_REVIEW' ? 'REVIEW' : 'HOLD'

export type SliceNode<T> = { leaf: T; weight: number } | { dir: 'row' | 'col'; weight: number; kids: SliceNode<T>[] }

/** Slice-and-dice treemap: the largest item takes a slice, the rest split the remainder the other way. Weights become flex-grow. */
export function sliceTree<T>(items: T[], weightOf: (t: T) => number, dir: 'row' | 'col' = 'row'): SliceNode<T> {
  const [first, ...rest] = [...items].sort((a, b) => weightOf(b) - weightOf(a))
  if (!rest.length) return { leaf: first, weight: weightOf(first) }
  const tail = sliceTree(rest, weightOf, dir === 'row' ? 'col' : 'row')
  return { dir, weight: weightOf(first) + tail.weight, kids: [{ leaf: first, weight: weightOf(first) }, tail] }
}

export const ADAPTER_SLOTS = 24
const OFFLINE_TIMEOUT_SLOTS = 6
export type AdapterTick = 'OK' | 'TIMEOUT'
/** Synthetic adapter check history, oldest first: a pure function of the mode. Offline turns the latest slots to TIMEOUT. */
export const adapterTicks = (mode: AdapterMode): AdapterTick[] =>
  Array.from({ length: ADAPTER_SLOTS }, (_, i) => (mode === 'OFFLINE' && i >= ADAPTER_SLOTS - OFFLINE_TIMEOUT_SLOTS ? 'TIMEOUT' : 'OK'))

/** 'ANOMALY · 412 ms · HIGH', 'OFFLINE · 2500 ms · UNKNOWN', or '· PENDING' while the request is in flight. */
export function adapterReadout(mode: AdapterMode, signal: CaseState['signal']) {
  return signal ? `${mode} · ${signal.latency_ms} ms · ${signal.risk_band}` : `${mode} · PENDING`
}
