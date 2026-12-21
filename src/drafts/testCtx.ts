// Hand-built minimal inputs for the drafts/export tests. Synthetic only.
import type { CaseClass, CaseFixture, CaseState, IdentitySignalFields, Obligation, StatuteRule } from '../types'
import type { DraftContext } from './templates'

const fields: IdentitySignalFields = {
  risk_band: 'HIGH',
  phone_tenure_days: 3,
  email_age_days: 2,
  carrier_swap_flag: true,
  voip_flag: true,
  sim_swap_indicator: false,
  device_geo_mismatch: true,
  beneficiary_entity_match: false,
  trusted_contact_risk_overlap: false,
  synthetic_id_score: 0.2,
  explain_codes: ['R_PHONE_NEW', 'R_EMAIL_NEW'],
}

export function rule(id: StatuteRule['id'], citation: string, extra: Partial<StatuteRule> = {}): StatuteRule {
  return {
    id,
    version: '2022-03-17',
    citation,
    title: citation,
    jurisdiction: id.startsWith('CA_') ? 'CA' : id.startsWith('FIRM_') ? 'FIRM_POLICY' : 'FINRA',
    applies_to: ['BROKER_DEALER'],
    effective_date: '2022-03-17',
    source_url: 'https://www.finra.org/rules-guidance/rulebooks/finra-rules/2165',
    verified_on: '2026-12-01',
    params: { notify_bd: 2, initial_hold_bd: 15 },
    summary: `Summary of ${citation}, with a comma.`,
    exceptions: [],
    ...extra,
  }
}

export function fixture(extra: Partial<CaseFixture> = {}): CaseFixture {
  return {
    id: 'C01',
    index: 1,
    title: 'Urgent third-party wire',
    client: {
      display_name: 'Arthur Halstead',
      ages: [78],
      state: 'CA',
      impairment_flag: true,
      deceased_days_ago: null,
      household_aum_usd: 1_840_000,
      profile_note: 'Widowed, CA resident',
    },
    event: {
      type: 'THIRD_PARTY_WIRE',
      amount_usd: 185_000,
      counterparty: 'Brightline Holdings LLC',
      counterparty_detail: 'Entity formed 21 days ago',
      requested_at_utc: '2026-12-16T22:10:00.000Z',
      trailing_12mo_median_disbursement_usd: 6_500,
    },
    exploitation_suspected: true,
    delta: [
      { field: 'Mobile on file', before: '(415) 555-0100', requested: '(628) 555-0199', changed: true, changed_hours_ago: 30, severity: 'HOLD' },
      { field: 'Email on file', before: 'a.halstead@example.com', requested: 'ahalstead.new@example.net', changed: true, changed_hours_ago: 28, severity: 'WARN' },
    ],
    red_flags: ['Wire is 28x the trailing median disbursement', 'Counterparty entity is 21 days old'],
    trusted_contact: { name: 'Dana Halstead', relationship: 'Daughter', on_file_year: 2021 },
    crm_notes: [{ at_utc: '2026-12-15T18:00:00.000Z', text: 'Client called, sounded rushed.' }],
    gates: [
      { id: 'callback_prior_phone', label: 'Callback on the phone number on file before the change', kind: 'CALLBACK', min_role: 'OPS_ANALYST' },
      { id: 'letters_testamentary', label: 'Letters testamentary', kind: 'DOCUMENT', min_role: 'OPS_ANALYST' },
      { id: 'death_certificate', label: 'Certified death certificate', kind: 'DOCUMENT', min_role: 'OPS_ANALYST' },
    ],
    structuring: null,
    signal_request: {
      request_id: 'req-1',
      case_id: 'C01',
      event_type: 'THIRD_PARTY_WIRE',
      subject_ref: 'SYN-001',
      subject_age: 78,
      subject_state: 'CA',
      changed_fields: ['mobile', 'email'],
      counterparty_name: 'Brightline Holdings LLC',
      counterparty_entity_age_days: 21,
      requested_at_utc: '2026-12-16T22:10:00.000Z',
    },
    signal_payloads: { ANOMALY: fields, CLEAN: { ...fields, risk_band: 'LOW', explain_codes: [] } },
    default_adapter_mode: 'ANOMALY',
    release_label: 'Approve Wire',
    ...extra,
  }
}

export function state(extra: Partial<CaseState> = {}): CaseState {
  return {
    case_id: 'C01',
    regime: 'DUAL_REG_BD_CA',
    role: 'REGISTERED_PRINCIPAL_24',
    adapter_mode: 'ANOMALY',
    signal: { ...fields, provider: 'Identity check service', status: 'OK', latency_ms: 120, request_id: 'req-1' },
    scrub_bd: 3,
    // Day 0 = Thu Dec 17, 2026 (request at 2:10 PM PT, after cutoff); bd 10 = Mon Jan 4, 2027; bd 15 = Mon Jan 11, 2027.
    hold: { stage: 'INITIAL', placed_bd: 0, expires_bd: 10, finra_expires_bd: 15, ca_expires_bd: 10, basis: ['FINRA_2165', 'CA_WIC_15630_2'] },
    gates_cleared: { death_certificate: { by: 'OPS_ANALYST', sim_bd: 1 } },
    rules_acked: [],
    parties_notified_bd: 1,
    tc: { status: 'PENDING', rationale: null, by: null, sim_bd: null },
    agency_reports: [],
    ca_extension_requested_by: null,
    written_report_filed_bd: null,
    cco_escalated_bd: null,
    structuring_on: false,
    tampered: false,
    released: null,
    rejected: null,
    log: [],
    last_denial: null,
    ...extra,
  }
}

export const obligations: Obligation[] = [
  {
    id: 'finra2165_notify',
    rule_id: 'FINRA_2165',
    label: 'Notify authorized parties and trusted contact',
    anchor: 'HOLD_PLACED',
    unit: 'BUSINESS_DAY',
    due_bd: 2,
    due_date: 20_805,
    status: 'OPEN',
    citation: 'FINRA Rule 2165(b)(2)',
  },
  {
    id: 'ca15630_2_written_report',
    rule_id: 'CA_WIC_15630_2',
    label: 'Written report to APS, local law enforcement and the DFPI',
    anchor: 'REPORT',
    unit: 'WORKING_DAY',
    due_bd: 2,
    due_date: 20_805,
    status: 'OPEN',
    citation: 'Cal. Welf. & Inst. Code § 15630.2(b)(1)',
  },
  {
    id: 'finra2165_hold_expiry',
    rule_id: 'FINRA_2165',
    label: 'FINRA hold expires unless extended or approved',
    anchor: 'HOLD_PLACED',
    unit: 'BUSINESS_DAY',
    due_bd: 15,
    due_date: 20_829,
    status: 'OPEN',
    citation: 'FINRA Rule 2165(b)(2)–(4)',
  },
  {
    id: 'ca15630_2_delay_expiry',
    rule_id: 'CA_WIC_15630_2',
    label: 'CA delay expires',
    anchor: 'HOLD_PLACED',
    unit: 'BUSINESS_DAY',
    due_bd: 10,
    due_date: 20_822,
    status: 'OPEN',
    citation: 'Cal. Welf. & Inst. Code § 15630.2(j)(2)(B)',
  },
]

export const RULES_2165_CA = [
  rule('FINRA_2165', 'FINRA Rule 2165'),
  rule('CA_WIC_15630_2', 'Cal. Welf. & Inst. Code § 15630.2'),
  rule('FINRA_4512', 'FINRA Rule 4512'),
  rule('FINRA_4511_SEA_17A4', 'FINRA Rule 4511 / SEA Rule 17a-4'),
]

export function ctx(caseClass: CaseClass, extra: Partial<DraftContext> = {}): DraftContext {
  return { fixture: fixture(), state: state(), caseClass, rules: RULES_2165_CA, obligations, ...extra }
}
