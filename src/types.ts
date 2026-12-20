// FROZEN CONTRACT. Every lane codes against this file. Do not edit it; raise a change with the orchestrator.
// Time model: all internal dates are UTC date integers (days since 1970-01-01) or ISO-8601 UTC strings.
// Every user-facing timestamp is rendered in Pacific Time (America/Los_Angeles), never raw UTC/Z.

/** Days since 1970-01-01 (UTC calendar date, no time of day). */
export type DateInt = number

export type Regime = 'DUAL_REG_BD_CA' | 'BROKER_DEALER_FINRA' | 'STANDALONE_RIA_CA'
export type Role = 'OPS_ANALYST' | 'REGISTERED_PRINCIPAL_24' | 'CCO_COMPLIANCE'
export type CaseId = 'C01' | 'C02' | 'C03' | 'C04'
export type AdapterMode = 'ANOMALY' | 'CLEAN' | 'OFFLINE'
export type Posture = 'BONE' | 'HOLD' | 'WARN' | 'CLEARED'

/** Computed per case + regime by the rules engine, never stored on a fixture. */
export type CaseClass =
  | 'SPECIFIED_ADULT_EXPLOITATION_HOLD' // Case 01: FINRA 2165 and/or CA WIC 15630.2 depending on regime
  | 'NON_2165_ESTATE_HOLD' // Case 02
  | 'ATO_FRAUD_OPS_HOLD' // Case 03
  | 'ADULT_65_PLUS_INFO_ONLY' // Case 04

export type RuleId =
  | 'FINRA_2165'
  | 'FINRA_4512'
  | 'FINRA_4511_SEA_17A4'
  | 'CA_WIC_15630_2'
  | 'CA_WIC_15630_1'
  | 'SEC_REG_S_ID'
  | 'FIRM_ESTATE_PROCEDURE'
  | 'FIRM_ATO_PROCEDURE'

export type ServicingEventType =
  | 'THIRD_PARTY_WIRE'
  | 'ESTATE_DISTRIBUTION_REQUEST'
  | 'FULL_ACAT_OUT'
  | 'FIRST_PARTY_ESCROW_WIRE'

// ---------- Statutes (versioned data, never hardcoded in JSX) ----------

export interface StatuteRule {
  id: RuleId
  version: string // e.g. '2022-03-17' for the 2165 amendment in force
  citation: string // 'FINRA Rule 2165'
  title: string
  jurisdiction: 'FINRA' | 'SEC' | 'CA' | 'FIRM_POLICY'
  applies_to: Array<'BROKER_DEALER' | 'INVESTMENT_ADVISER' | 'FINANCIAL_INSTITUTION' | 'FIRM'>
  effective_date: string // ISO date
  source_url: string // primary source (finra.org, ecfr.gov, leginfo.legislature.ca.gov); '' for FIRM_POLICY
  verified_on: string // ISO date the primary text was checked
  /** Numeric clock parameters in business days (bd) or working days (wd), e.g. { notify_bd: 2, initial_hold_bd: 15 }. */
  params: Record<string, number>
  summary: string
  exceptions: string[]
}

// ---------- Identity signal contract (the SentiLink plug-in point) ----------

export interface IdentitySignalRequest {
  request_id: string
  case_id: CaseId
  event_type: ServicingEventType
  subject_ref: string // synthetic party reference, never real PII
  subject_age: number
  subject_state: string // 'CA'
  changed_fields: Array<'email' | 'mobile' | 'address' | 'beneficiary' | 'poa' | 'bank_instructions'>
  counterparty_name: string | null
  counterparty_entity_age_days: number | null
  requested_at_utc: string
}

export type SignalStatus = 'MOCK' | 'OK' | 'TIMEOUT' | 'UNAVAILABLE'

export interface IdentitySignalFields {
  risk_band: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN'
  phone_tenure_days: number | null
  email_age_days: number | null
  carrier_swap_flag: boolean | null
  voip_flag: boolean | null
  sim_swap_indicator: boolean | null
  device_geo_mismatch: boolean | null
  beneficiary_entity_match: boolean | null
  trusted_contact_risk_overlap: boolean | null
  synthetic_id_score: number | null // 0..1
  explain_codes: string[]
}

export interface IdentitySignalResponse extends IdentitySignalFields {
  provider: string // 'SentiLink (mock adapter)'
  status: SignalStatus
  latency_ms: number
  request_id: string
}

export interface IdentitySignalAdapter {
  readonly provider: string
  request(req: IdentitySignalRequest, mode: AdapterMode): Promise<IdentitySignalResponse>
}

// ---------- Case fixtures (synthetic) ----------

export interface DeltaRow {
  field: string // 'Email on file'
  before: string
  requested: string
  changed: boolean
  changed_hours_ago: number | null
  severity: 'INFO' | 'WARN' | 'HOLD'
}

export interface StructuringTransfer {
  account: string // 'Individual ••4821'
  rail: 'Wire' | 'ACH'
  amount_usd: number
  days_ago: number
  payee: string
}

export interface StructuringScenario {
  window_bd: number
  firm_callback_threshold_usd: number
  transfers: StructuringTransfer[]
}

export interface GateDef {
  id: string // 'callback_prior_phone'
  label: string // plain English requirement
  kind: 'CALLBACK' | 'DOCUMENT' | 'REVIEW' | 'ATTESTATION'
  /** Lowest role allowed to clear this gate. */
  min_role: Role
}

export interface CaseFixture {
  id: CaseId
  index: 1 | 2 | 3 | 4
  title: string // 'Urgent third-party wire'
  client: {
    display_name: string // 'Arthur Halstead'
    ages: number[] // [78] or [71, 69]
    state: string // 'CA'
    impairment_flag: boolean
    deceased_days_ago: number | null
    household_aum_usd: number
    profile_note: string // 'Widowed, CA resident'
  }
  event: {
    type: ServicingEventType
    amount_usd: number
    counterparty: string
    counterparty_detail: string
    requested_at_utc: string // ISO UTC; rendered in PT
    trailing_12mo_median_disbursement_usd: number | null
  }
  /** Human-judged reasonable-belief flag; the engine never infers exploitation on its own. */
  exploitation_suspected: boolean
  delta: DeltaRow[]
  red_flags: string[] // deterministic, plain-English triggers shown in the rule breakdown
  trusted_contact: { name: string; relationship: string; on_file_year: number } | null
  crm_notes: Array<{ at_utc: string; text: string }>
  gates: GateDef[]
  structuring: StructuringScenario | null
  signal_request: IdentitySignalRequest
  signal_payloads: { ANOMALY: IdentitySignalFields; CLEAN: IdentitySignalFields }
  default_adapter_mode: AdapterMode
  release_label: string // 'Approve Wire', 'Release ACAT', 'Distribute per counsel'
}

// ---------- Engine outputs ----------

export type ObligationStatus = 'NOT_TRIGGERED' | 'OPEN' | 'DUE_SOON' | 'MET' | 'SUPPRESSED' | 'EXPIRED'

export interface Obligation {
  id: string // 'finra2165_notify'
  rule_id: RuleId
  label: string
  anchor: 'REQUEST' | 'HOLD_PLACED' | 'REPORT'
  unit: 'BUSINESS_DAY' | 'WORKING_DAY' | 'IMMEDIATE'
  due_bd: number | null // business-day index from Day 0
  due_date: DateInt | null
  status: ObligationStatus
  citation: string
}

export type HoldStage = 'NONE' | 'INITIAL' | 'INTERNAL_EXTENSION' | 'AGENCY_EXTENSION' | 'RELEASED'

export interface HoldState {
  stage: HoldStage
  placed_bd: number | null
  expires_bd: number | null // binding (earliest) expiry across rails; EXPIRED_LOCKED when scrub_bd > expires_bd and not escalated/released
  finra_expires_bd: number | null // FINRA 2165 clock alone (null when the regime has no FINRA rail)
  ca_expires_bd: number | null // CA WIC 15630.2 delay clock alone (null when the regime has no CA rail)
  basis: RuleId[]
}

/** Every rule the engine considered for a case, including the ones it ruled out and why (rule-trigger breakdown). */
export interface RuleDetermination {
  rule_id: RuleId
  applies: boolean
  reason: string // plain English, e.g. 'Not applicable: client is 54 with no impairment flag, so not a Specified Adult'
}

export type DenialReason =
  | 'ROLE_NOT_AUTHORIZED'
  | 'RATIONALE_TOO_SHORT'
  | 'REGIME_FORBIDS_SELF_EXTENSION'
  | 'AGENCY_REPORT_REQUIRED'
  | 'EXTENSION_SEQUENCE_INVALID'
  | 'MAX_HOLD_EXCEEDED'
  | 'NO_ACTIVE_HOLD'
  | 'HOLD_ALREADY_PLACED'
  | 'HOLD_EXPIRED_LOCKED'
  | 'GATES_OPEN'
  | 'IDENTITY_SIGNAL_UNAVAILABLE'
  | 'TAMPER_DETECTED'
  | 'RULE_NOT_APPLICABLE'
  | 'ALREADY_DONE'
  | 'RATIONALE_REQUIRED'

export interface ReleaseGate {
  allowed: boolean
  blockers: Array<{ reason: DenialReason; message: string }>
}

// ---------- Reducer ----------

export type Agency = 'APS' | 'DFPI' | 'LAW_ENFORCEMENT' | 'COURT'

/** A reviewer action before its rationale is attached. */
export type ReviewerActionBody =
  | { type: 'ACK_RULE'; rule_id: RuleId }
  | { type: 'CLEAR_GATE'; gate_id: string; note?: string }
  | { type: 'PLACE_HOLD' }
  | { type: 'NOTIFY_AUTHORIZED_PARTIES' }
  | { type: 'NOTIFY_TRUSTED_CONTACT' }
  | { type: 'SUPPRESS_TC_NOTICE' } // rationale must be typed by the person (>= 20 chars)
  | { type: 'EXTEND_INTERNAL_REVIEW' } // FINRA 2165 +10 bd
  | { type: 'LOG_AGENCY_REPORT'; agency: Agency }
  | { type: 'EXTEND_AGENCY_REPORTED' } // FINRA 2165 +30 bd, requires a logged agency report
  | { type: 'LOG_CA_AGENCY_EXTENSION_REQUEST'; agency: Agency } // CA 15630.2(j)(2)(B): agency asks; delay runs to 25 bd from start. Not a firm self-extension.
  | { type: 'FILE_WRITTEN_REPORT' } // CA 15630.2(b)(1): written report to APS + law enforcement + DFPI within 2 working days of a phone report
  | { type: 'CCO_ESCALATE' }
  | { type: 'REJECT_REQUEST' }
  | { type: 'APPROVE_RELEASE' }

/** Every reviewer action carries a rationale; a blank one is denied RATIONALE_REQUIRED. */
export type ReviewerAction = ReviewerActionBody & { rationale: string; rationale_source?: RationaleSource }

/** Where the logged words came from: typed from blank, the suggestion as offered, or the suggestion edited. */
export type RationaleSource = 'TYPED' | 'SUGGESTED' | 'EDITED'

export type Action =
  | { type: 'LOAD_CASE'; case_id: CaseId }
  | { type: 'RESET' }
  | { type: 'SET_REGIME'; regime: Regime }
  | { type: 'SET_ROLE'; role: Role }
  | { type: 'SET_ADAPTER_MODE'; mode: AdapterMode }
  | { type: 'SIGNAL_RECEIVED'; response: IdentitySignalResponse }
  | { type: 'SCRUB_TO'; bd: number }
  | { type: 'TOGGLE_STRUCTURING'; on: boolean }
  | { type: 'SET_TAMPERED'; tampered: boolean } // fed by ledger verification so release locks on a broken chain
  | ReviewerAction

/** Every action may carry a wall-clock stamp; the dispatch wrapper adds it, tests pass a fixed one. */
export type StampedAction = Action & { at_utc?: string }

export interface LedgerDraft {
  seq: number // 0-based, gapless
  at_utc: string
  sim_bd: number
  case_id: CaseId
  actor_role: Role
  actor_name: string // synthetic person for the role, or 'Mock identity adapter'
  action: string // Action['type']
  outcome: 'APPLIED' | 'DENIED'
  rationale: string // never empty; system actions get an auto rationale
  timestamp_pt: string // formatIsoPT(at_utc), e.g. 'Wed Dec 16, 2026 · 2:10 PM PT'
  detail: Record<string, string | number | boolean | null>
}

export interface LedgerEntry extends LedgerDraft {
  prev_hash: string // '0'.repeat(64) for seq 0
  entry_hash: string // SHA-256 hex over canonical JSON of the draft fields + prev_hash
}

export type ChainVerdict =
  | { ok: true; head_hash: string; length: number }
  | { ok: false; broken_seq: number; expected_hash: string; found_hash: string }

export interface CaseState {
  case_id: CaseId
  regime: Regime
  role: Role
  adapter_mode: AdapterMode
  signal: IdentitySignalResponse | null
  scrub_bd: number // 0..60
  hold: HoldState
  gates_cleared: Record<string, { by: Role; sim_bd: number; note?: string }>
  rules_acked: RuleId[]
  parties_notified_bd: number | null
  tc: { status: 'PENDING' | 'NOTIFIED' | 'SUPPRESSED'; rationale: string | null; by: Role | null; sim_bd: number | null }
  agency_reports: Array<{ agency: Agency; sim_bd: number }>
  ca_extension_requested_by: Agency | null
  written_report_filed_bd: number | null
  cco_escalated_bd: number | null
  structuring_on: boolean
  tampered: boolean
  released: { by: Role; sim_bd: number } | null
  rejected: { by: Role; sim_bd: number } | null
  log: LedgerDraft[] // append-only; DENIED attempts are logged too
  last_denial: { action: Action['type']; reason: DenialReason; message: string } | null
}
