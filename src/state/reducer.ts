import type { CaseId, CaseState, DenialReason, LedgerDraft, Regime, ReviewerAction, Role, StampedAction } from '../types'
import { ACTOR_NAMES, CASES, SIGNAL_ACTOR_NAME } from '../fixtures/cases'
import { formatIsoPT } from '../format'
import { applicableRules, classifyCase, holdClocks, regimeRails } from '../rules/engine'
import { STATUTES } from '../rules/statutes'
import { RANK, isExpiredLocked, releaseGate } from './selectors'

const EPOCH = '1970-01-01T00:00:00.000Z'
/** Firm WSP control (not rule text): a suppressed Trusted Contact notice needs a written rationale. */
const MIN_RATIONALE_CHARS = 20
const P2165 = STATUTES.FINRA_2165.params

/** Canned reason per reviewer action. The Trusted Contact suppression has none: the person must write it. */
export const DEFAULT_RATIONALE: Record<Exclude<ReviewerAction['type'], 'SUPPRESS_TC_NOTICE'>, string> = {
  ACK_RULE: 'Read the rule and confirmed it applies to this request.',
  CLEAR_GATE: 'Completed the required check and recorded the result.',
  PLACE_HOLD: 'Reasonable belief of financial exploitation; holding the disbursement while we review.',
  NOTIFY_AUTHORIZED_PARTIES: 'Told the account parties about the hold as the rule requires.',
  NOTIFY_TRUSTED_CONTACT: 'Told the Trusted Contact on file about the hold.',
  EXTEND_INTERNAL_REVIEW: 'Internal review supports the exploitation concern; extending the hold.',
  LOG_AGENCY_REPORT: 'Reported the matter to the agency.',
  EXTEND_AGENCY_REPORTED: 'Agency report is on file and review continues; extending the hold.',
  LOG_CA_AGENCY_EXTENSION_REQUEST: 'The agency asked us to keep the delay in place.',
  FILE_WRITTEN_REPORT: 'Filed the written report that follows the phone report.',
  CCO_ESCALATE: 'Escalated to the CCO for a decision on the hold.',
  REJECT_REQUEST: 'Rejected the request / took exception pending client verification.',
  APPROVE_RELEASE: 'Every required check is complete; approving the request.',
}

const ROLE_TEXT: Record<Role, string> = {
  OPS_ANALYST: 'Ops Analyst',
  REGISTERED_PRINCIPAL_24: 'Principal · S24',
  CCO_COMPLIANCE: 'CCO',
}

export function initialState(case_id: CaseId, opts: { regime?: Regime; role?: Role; at_utc?: string } = {}): CaseState {
  const regime = opts.regime ?? 'DUAL_REG_BD_CA'
  const role = opts.role ?? 'OPS_ANALYST'
  const f = CASES[case_id]
  return {
    case_id,
    regime,
    role,
    adapter_mode: f.default_adapter_mode,
    signal: null,
    scrub_bd: 0,
    hold: { stage: 'NONE', placed_bd: null, expires_bd: null, finra_expires_bd: null, ca_expires_bd: null, basis: [] },
    gates_cleared: {},
    rules_acked: [],
    parties_notified_bd: null,
    tc: { status: 'PENDING', rationale: null, by: null, sim_bd: null },
    agency_reports: [],
    ca_extension_requested_by: null,
    written_report_filed_bd: null,
    cco_escalated_bd: null,
    structuring_on: false,
    tampered: false,
    released: null,
    rejected: null,
    log: [
      {
        seq: 0,
        at_utc: opts.at_utc ?? EPOCH,
        sim_bd: 0,
        case_id,
        actor_role: role,
        actor_name: ACTOR_NAMES[role],
        action: 'CASE_OPENED',
        outcome: 'APPLIED',
        rationale: `Case opened for review: ${f.title}.`,
        timestamp_pt: formatIsoPT(opts.at_utc ?? EPOCH),
        detail: { title: f.title, regime },
      },
    ],
    last_denial: null,
  }
}

function withClocks(s: CaseState): CaseState {
  const cls = classifyCase(CASES[s.case_id], s.regime)
  return { ...s, hold: { ...s.hold, ...holdClocks(cls, s.regime, s.hold, s.ca_extension_requested_by !== null) } }
}

function append(
  s: CaseState,
  a: StampedAction,
  outcome: LedgerDraft['outcome'],
  detail: LedgerDraft['detail'],
  rationale: string,
  actor_name = ACTOR_NAMES[s.role],
): LedgerDraft[] {
  const at_utc = a.at_utc ?? EPOCH
  return [
    ...s.log,
    {
      seq: s.log.length,
      at_utc,
      sim_bd: s.scrub_bd,
      case_id: s.case_id,
      actor_role: s.role,
      actor_name,
      action: a.type,
      outcome,
      rationale,
      timestamp_pt: formatIsoPT(at_utc),
      detail,
    },
  ]
}

function detailOf(a: StampedAction): LedgerDraft['detail'] {
  const d: LedgerDraft['detail'] = {}
  for (const [k, v] of Object.entries(a)) {
    if (k === 'type' || k === 'at_utc' || k === 'rationale') continue
    if (k === 'response') {
      const r = a.type === 'SIGNAL_RECEIVED' ? a.response : null
      if (r) Object.assign(d, { provider: r.provider, status: r.status, risk_band: r.risk_band, request_id: r.request_id })
    } else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) d[k] = v
  }
  return d
}

type Result = { deny: DenialReason; message: string } | { next: CaseState }
const deny = (reason: DenialReason, message: string): Result => ({ deny: reason, message })

const CLOSED_DENY = (s: CaseState) =>
  s.rejected !== null || s.released !== null
    ? deny('ALREADY_DONE', 'This request is closed (approved or rejected); no further hold actions.')
    : null

function review(s: CaseState, a: ReviewerAction): Result {
  const f = CASES[s.case_id]
  const rank = RANK[s.role]
  const principal = rank >= RANK.REGISTERED_PRINCIPAL_24
  const rails = regimeRails(s.regime)
  const cls = classifyCase(f, s.regime)
  const active = s.hold.stage === 'INITIAL' || s.hold.stage === 'INTERNAL_EXTENSION' || s.hold.stage === 'AGENCY_EXTENSION'
  const needPrincipal = () => deny('ROLE_NOT_AUTHORIZED', 'A registered principal or the CCO must take this action.')

  switch (a.type) {
    case 'ACK_RULE':
      return { next: s.rules_acked.includes(a.rule_id) ? s : { ...s, rules_acked: [...s.rules_acked, a.rule_id] } }

    case 'CLEAR_GATE': {
      const g = f.gates.find((x) => x.id === a.gate_id)
      if (!g || s.gates_cleared[a.gate_id]) return deny('ALREADY_DONE', g ? `${g.label} is already cleared.` : `Unknown gate ${a.gate_id}.`)
      if (rank < RANK[g.min_role]) return deny('ROLE_NOT_AUTHORIZED', `${g.label} needs a higher role than ${s.role}.`)
      if (a.gate_id === 'tc_disposition' && f.trusted_contact && s.tc.status === 'PENDING')
        return deny('GATES_OPEN', 'Notify the Trusted Contact or record a suppression first.')
      const entry = { by: s.role, sim_bd: s.scrub_bd, ...(a.note ? { note: a.note } : {}) }
      return { next: { ...s, gates_cleared: { ...s.gates_cleared, [g.id]: entry } } }
    }

    case 'PLACE_HOLD':
      if (!principal) return needPrincipal()
      if (CLOSED_DENY(s)) return CLOSED_DENY(s)!
      if (cls === 'ADULT_65_PLUS_INFO_ONLY') return deny('RULE_NOT_APPLICABLE', 'No exploitation is suspected, so there is no basis for a hold.')
      if (s.hold.stage !== 'NONE') return deny('HOLD_ALREADY_PLACED', 'A hold is already in place on this request.')
      return { next: withClocks({ ...s, hold: { ...s.hold, stage: 'INITIAL', placed_bd: s.scrub_bd, basis: applicableRules(f, s.regime) } }) }

    case 'EXTEND_INTERNAL_REVIEW':
    case 'EXTEND_AGENCY_REPORTED': {
      const internal = a.type === 'EXTEND_INTERNAL_REVIEW'
      if (!principal) return needPrincipal()
      if (CLOSED_DENY(s)) return CLOSED_DENY(s)!
      if (!active) return deny('NO_ACTIVE_HOLD', 'There is no active hold to extend.')
      if (!rails.finra) return deny('REGIME_FORBIDS_SELF_EXTENSION', 'California § 15630.2 allows no firm self-extension; only APS, law enforcement, the DFPI or a court can extend the delay.')
      if (cls !== 'SPECIFIED_ADULT_EXPLOITATION_HOLD') return deny('RULE_NOT_APPLICABLE', 'FINRA 2165 extensions apply only to a Specified Adult hold.')
      if (s.hold.stage === 'AGENCY_EXTENSION') return deny('MAX_HOLD_EXCEEDED', `FINRA 2165 self-extensions stop at ${P2165.max_total_bd} business days.`)
      if (s.hold.stage !== (internal ? 'INITIAL' : 'INTERNAL_EXTENSION'))
        return deny('EXTENSION_SEQUENCE_INVALID', internal ? 'The internal-review extension follows the initial hold only.' : 'The agency-reported extension follows the internal-review extension only.')
      if (s.hold.expires_bd !== null && s.scrub_bd > s.hold.expires_bd) return deny('HOLD_EXPIRED_LOCKED', 'The hold has already expired; it cannot be extended.')
      if (isExpiredLocked(s)) return deny('HOLD_EXPIRED_LOCKED', 'The hold has already expired; escalate to the CCO.')
      if (!internal && s.agency_reports.length === 0) return deny('AGENCY_REPORT_REQUIRED', `Log a report to a state regulator, agency or court before the ${P2165.agency_reported_ext_bd} business-day extension.`)
      const total = P2165.initial_hold_bd + P2165.internal_review_ext_bd + (internal ? 0 : P2165.agency_reported_ext_bd)
      if (total > P2165.max_total_bd) return deny('MAX_HOLD_EXCEEDED', `FINRA 2165 self-extensions stop at ${P2165.max_total_bd} business days.`)
      return { next: withClocks({ ...s, hold: { ...s.hold, stage: internal ? 'INTERNAL_EXTENSION' : 'AGENCY_EXTENSION' } }) }
    }

    case 'LOG_CA_AGENCY_EXTENSION_REQUEST':
      if (!principal) return needPrincipal()
      if (CLOSED_DENY(s)) return CLOSED_DENY(s)!
      if (!rails.ca) return deny('RULE_NOT_APPLICABLE', 'The California delay rules do not apply in this regime.')
      if (!active) return deny('NO_ACTIVE_HOLD', 'There is no active delay for an agency to extend.')
      if (s.ca_extension_requested_by !== null) return deny('ALREADY_DONE', 'An agency extension request is already logged.')
      if (s.hold.expires_bd !== null && s.scrub_bd > s.hold.expires_bd) return deny('HOLD_EXPIRED_LOCKED', 'The hold has already expired; it cannot be extended.')
      if (isExpiredLocked(s)) return deny('HOLD_EXPIRED_LOCKED', 'The delay has already expired; escalate to the CCO.')
      return { next: withClocks({ ...s, ca_extension_requested_by: a.agency }) }

    case 'SUPPRESS_TC_NOTICE':
      if (!principal) return deny('ROLE_NOT_AUTHORIZED', 'Only a registered principal or the CCO may suppress the Trusted Contact notice.')
      if (CLOSED_DENY(s)) return CLOSED_DENY(s)!
      if (!f.trusted_contact) return deny('RULE_NOT_APPLICABLE', 'No Trusted Contact is on file.')
      if (s.tc.status !== 'PENDING') return deny('ALREADY_DONE', 'The Trusted Contact notice is already resolved.')
      if (a.rationale.trim().length < MIN_RATIONALE_CHARS) return deny('RATIONALE_TOO_SHORT', `Write a rationale of at least ${MIN_RATIONALE_CHARS} characters (firm WSP).`)
      return { next: { ...s, tc: { status: 'SUPPRESSED', rationale: a.rationale.trim(), by: s.role, sim_bd: s.scrub_bd } } }

    case 'NOTIFY_TRUSTED_CONTACT':
      if (CLOSED_DENY(s)) return CLOSED_DENY(s)!
      if (!f.trusted_contact) return deny('RULE_NOT_APPLICABLE', 'No Trusted Contact is on file.')
      if (s.tc.status !== 'PENDING') return deny('ALREADY_DONE', s.tc.status === 'SUPPRESSED' ? 'The Trusted Contact notice was suppressed.' : 'The Trusted Contact was already notified.')
      return { next: { ...s, tc: { status: 'NOTIFIED', rationale: null, by: s.role, sim_bd: s.scrub_bd } } }

    case 'NOTIFY_AUTHORIZED_PARTIES':
      if (CLOSED_DENY(s)) return CLOSED_DENY(s)!
      if (s.hold.stage === 'NONE') return deny('NO_ACTIVE_HOLD', 'Place a hold before notifying authorized parties.')
      if (s.parties_notified_bd !== null) return deny('ALREADY_DONE', 'Authorized parties were already notified.')
      return { next: { ...s, parties_notified_bd: s.scrub_bd } }

    case 'LOG_AGENCY_REPORT':
      if (!principal) return needPrincipal()
      return { next: { ...s, agency_reports: [...s.agency_reports, { agency: a.agency, sim_bd: s.scrub_bd }] } }

    case 'FILE_WRITTEN_REPORT':
      if (!principal) return needPrincipal()
      if (!rails.ca) return deny('RULE_NOT_APPLICABLE', 'The California written report does not apply in this regime.')
      if (s.written_report_filed_bd !== null) return deny('ALREADY_DONE', 'The written report is already filed.')
      return { next: { ...s, written_report_filed_bd: s.scrub_bd } }

    case 'CCO_ESCALATE':
      if (s.role !== 'CCO_COMPLIANCE') return deny('ROLE_NOT_AUTHORIZED', 'Only the CCO can take an escalation.')
      if (s.cco_escalated_bd !== null) return deny('ALREADY_DONE', 'The case is already escalated to the CCO.')
      return { next: { ...s, cco_escalated_bd: s.scrub_bd } }

    case 'REJECT_REQUEST':
      if (s.released !== null) return deny('ALREADY_DONE', 'The request is already approved.')
      if (s.rejected !== null) return deny('ALREADY_DONE', 'The request is already rejected.')
      if (!principal) return needPrincipal()
      if (a.rationale.trim().length < MIN_RATIONALE_CHARS) return deny('RATIONALE_TOO_SHORT', `Write a rationale of at least ${MIN_RATIONALE_CHARS} characters.`)
      return { next: { ...s, rejected: { by: s.role, sim_bd: s.scrub_bd }, hold: s.hold.stage === 'NONE' ? s.hold : { ...s.hold, stage: 'RELEASED' } } }

    case 'APPROVE_RELEASE': {
      if (s.released !== null) return deny('ALREADY_DONE', 'The request is already approved.')
      if (s.rejected !== null) return deny('ALREADY_DONE', 'The request was rejected / exception taken.')
      if (!principal) return needPrincipal()
      const gate = releaseGate(f, s)
      if (!gate.allowed) return deny(gate.blockers[0].reason, gate.blockers[0].message)
      if (Object.values(s.gates_cleared).some((g) => g.by === s.role))
        return deny('ROLE_NOT_AUTHORIZED', 'Dual control: the approver cannot be a role that cleared a check on this case.')
      return { next: { ...s, released: { by: s.role, sim_bd: s.scrub_bd }, hold: { ...s.hold, stage: 'RELEASED' } } }
    }
  }
}

const REVIEWER = new Set([
  'ACK_RULE', 'CLEAR_GATE', 'PLACE_HOLD', 'NOTIFY_AUTHORIZED_PARTIES', 'NOTIFY_TRUSTED_CONTACT', 'SUPPRESS_TC_NOTICE',
  'EXTEND_INTERNAL_REVIEW', 'LOG_AGENCY_REPORT', 'EXTEND_AGENCY_REPORTED', 'LOG_CA_AGENCY_EXTENSION_REQUEST',
  'FILE_WRITTEN_REPORT', 'CCO_ESCALATE', 'REJECT_REQUEST', 'APPROVE_RELEASE',
])
const isReviewer = (a: StampedAction): a is ReviewerAction & { at_utc?: string } => REVIEWER.has(a.type)

export function reducer(s: CaseState, a: StampedAction): CaseState {
  if (isReviewer(a)) {
    const why = a.rationale.trim()
    const reviewed = review(s, a)
    // precedence: role first, then a blank rationale, then the action's own rules
    const r = !why && !('deny' in reviewed && reviewed.deny === 'ROLE_NOT_AUTHORIZED') ? deny('RATIONALE_REQUIRED', 'Write a reason for this action.') : reviewed
    if ('deny' in r) {
      const logged = why || `No rationale given; denied ${r.deny}.`
      return { ...s, log: append(s, a, 'DENIED', { ...detailOf(a), reason: r.deny }, logged), last_denial: { action: a.type, reason: r.deny, message: r.message } }
    }
    return { ...r.next, log: append(s, a, 'APPLIED', detailOf(a), why), last_denial: null }
  }
  switch (a.type) {
    case 'LOAD_CASE':
      return initialState(a.case_id, { regime: s.regime, role: s.role, at_utc: a.at_utc })
    case 'RESET':
      return initialState(s.case_id, { regime: s.regime, role: s.role, at_utc: a.at_utc })
    case 'SET_ROLE':
      return { ...s, role: a.role, log: append(s, a, 'APPLIED', detailOf(a), `Reviewer role switched to ${ROLE_TEXT[a.role]}.`) }
    case 'SCRUB_TO':
      return { ...s, scrub_bd: a.bd }
    case 'SET_TAMPERED':
      return { ...s, tampered: a.tampered }
    case 'SET_REGIME': {
      const f = CASES[s.case_id]
      const next = { ...s, regime: a.regime }
      const basis = s.hold.stage === 'NONE' ? s.hold.basis : applicableRules(f, a.regime)
      return withClocks({ ...next, hold: { ...s.hold, basis } })
    }
    case 'SET_ADAPTER_MODE':
      return { ...s, adapter_mode: a.mode, signal: null, log: append(s, a, 'APPLIED', detailOf(a), `Identity provider switched to ${a.mode.toLowerCase()}.`) }
    case 'SIGNAL_RECEIVED': {
      const why = a.response.status === 'TIMEOUT' || a.response.status === 'UNAVAILABLE'
        ? 'Identity check unavailable — manual review required.'
        : `Identity check risk level: ${a.response.risk_band.toLowerCase()}.`
      return { ...s, signal: a.response, log: append(s, a, 'APPLIED', detailOf(a), why, SIGNAL_ACTOR_NAME) }
    }
    case 'TOGGLE_STRUCTURING':
      return { ...s, structuring_on: a.on }
  }
}
