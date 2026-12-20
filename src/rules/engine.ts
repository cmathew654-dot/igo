import type {
  CaseClass,
  CaseFixture,
  CaseState,
  HoldState,
  Obligation,
  ObligationStatus,
  Regime,
  RuleDetermination,
  RuleId,
} from '../types'
import { addBusinessDays, effectiveDay0 } from './calendar'
import { STATUTES } from './statutes'

const P2165 = STATUTES.FINRA_2165.params
const PCA = STATUTES.CA_WIC_15630_2.params
/** UI urgency window, not a statutory clock. */
const DUE_SOON_BD = 2

export function isSpecifiedAdult(client: CaseFixture['client']): boolean {
  if (client.deceased_days_ago !== null) return false
  return client.ages.some((a) => a >= 65 || (a >= 18 && client.impairment_flag))
}

export function regimeRails(regime: Regime): { finra: boolean; ca: boolean } {
  return {
    finra: regime === 'DUAL_REG_BD_CA' || regime === 'BROKER_DEALER_FINRA',
    ca: regime === 'DUAL_REG_BD_CA' || regime === 'STANDALONE_RIA_CA',
  }
}

export function classifyCase(f: CaseFixture, _regime: Regime): CaseClass {
  if (f.client.deceased_days_ago !== null) return 'NON_2165_ESTATE_HOLD'
  if (isSpecifiedAdult(f.client)) return f.exploitation_suspected ? 'SPECIFIED_ADULT_EXPLOITATION_HOLD' : 'ADULT_65_PLUS_INFO_ONLY'
  return 'ATO_FRAUD_OPS_HOLD'
}

export function applicableRules(f: CaseFixture, regime: Regime): RuleId[] {
  const { finra, ca } = regimeRails(regime)
  const records: RuleId[] = finra ? ['FINRA_4511_SEA_17A4'] : []
  switch (classifyCase(f, regime)) {
    case 'SPECIFIED_ADULT_EXPLOITATION_HOLD':
      return [...(finra ? (['FINRA_2165', 'FINRA_4512', 'FINRA_4511_SEA_17A4'] as RuleId[]) : []), ...(ca ? (['CA_WIC_15630_2'] as RuleId[]) : [])]
    case 'NON_2165_ESTATE_HOLD':
      return ['FIRM_ESTATE_PROCEDURE', ...records]
    case 'ATO_FRAUD_OPS_HOLD':
      return ['FIRM_ATO_PROCEDURE', 'SEC_REG_S_ID', ...records]
    case 'ADULT_65_PLUS_INFO_ONLY':
      return finra ? ['FINRA_4512'] : []
  }
}

const RULE_ORDER = Object.keys(STATUTES) as RuleId[]

export function ruleDeterminations(f: CaseFixture, regime: Regime): RuleDetermination[] {
  const applies = new Set(applicableRules(f, regime))
  const cls = classifyCase(f, regime)
  const { finra, ca } = regimeRails(regime)
  const c = f.client
  const who = c.deceased_days_ago !== null
    ? 'the client is deceased'
    : `the client is ${c.ages.join(' / ')}${c.impairment_flag ? ' with an impairment flag' : ' with no impairment flag'}`
  const specified = cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD' || cls === 'ADULT_65_PLUS_INFO_ONLY'

  const why = (id: RuleId): string => {
    if (id === 'CA_WIC_15630_1') return 'Not applicable: covers banks and credit unions only; broker-dealers and investment advisers report under § 15630.2(b).'
    const bdOnly = id === 'FINRA_2165' || id === 'FINRA_4512' || id === 'FINRA_4511_SEA_17A4'
    if (bdOnly && !finra) return 'Not applicable: applies only to FINRA-member broker-dealers, and this firm is a standalone California RIA.'
    if (id === 'CA_WIC_15630_2' && !ca) return 'Not applicable: this firm has no California registration in the selected regime.'
    if (applies.has(id)) {
      switch (id) {
        case 'FINRA_2165': return `Applies: ${who}, a Specified Adult, and exploitation is reasonably suspected.`
        case 'FINRA_4512': return specified && cls === 'ADULT_65_PLUS_INFO_ONLY'
          ? `Applies for information only: ${who}; no exploitation is suspected, so no hold. Confirm the Trusted Contact is current.`
          : 'Applies: the Trusted Contact on file is part of the hold notice.'
        case 'FINRA_4511_SEA_17A4': return 'Applies: every hold decision and notice is a book and record.'
        case 'CA_WIC_15630_2': return `Applies: ${who}, an elder under California law, and financial abuse is reasonably suspected.`
        case 'SEC_REG_S_ID': return 'Applies: contact details changed shortly before an outbound transfer, an identity theft red flag.'
        case 'FIRM_ESTATE_PROCEDURE': return 'Applies: the account owner has died; synthetic firm estate procedure.'
        case 'FIRM_ATO_PROCEDURE': return 'Applies: the request pattern matches account takeover; synthetic firm procedure.'
      }
    }
    if (id === 'FINRA_2165' || id === 'CA_WIC_15630_2' || id === 'FINRA_4512') {
      if (!specified) return `Not applicable: ${who}, so not a Specified Adult or elder.`
      return 'Not applicable: no financial exploitation is suspected, so there is no hold.'
    }
    if (id === 'FINRA_4511_SEA_17A4') return 'Not applicable: no hold or ops review record is created for this case.'
    if (id === 'SEC_REG_S_ID') return 'Not applicable: no identity theft red flag in this request.'
    if (id === 'FIRM_ESTATE_PROCEDURE') return 'Not applicable: the account owner is living.'
    return 'Not applicable: no account takeover pattern in this request.'
  }
  return RULE_ORDER.map((rule_id) => ({ rule_id, applies: applies.has(rule_id), reason: why(rule_id) }))
}

/** Per-rail statutory expiries (bd index from Day 0) and the binding one: the earliest clock binds (firm practice). */
export function holdClocks(
  cls: CaseClass,
  regime: Regime,
  hold: Pick<HoldState, 'stage' | 'placed_bd'>,
  caExtensionRequested: boolean,
): Pick<HoldState, 'expires_bd' | 'finra_expires_bd' | 'ca_expires_bd'> {
  if (cls !== 'SPECIFIED_ADULT_EXPLOITATION_HOLD' || hold.placed_bd === null || hold.stage === 'NONE')
    return { expires_bd: null, finra_expires_bd: null, ca_expires_bd: null }
  const { finra, ca } = regimeRails(regime)
  let total = P2165.initial_hold_bd
  if (hold.stage === 'INTERNAL_EXTENSION' || hold.stage === 'AGENCY_EXTENSION') total += P2165.internal_review_ext_bd
  if (hold.stage === 'AGENCY_EXTENSION') total += P2165.agency_reported_ext_bd
  const finra_expires_bd = finra ? hold.placed_bd + Math.min(total, P2165.max_total_bd) : null
  const ca_expires_bd = ca ? hold.placed_bd + (caExtensionRequested ? PCA.agency_ext_max_bd : PCA.initial_delay_bd) : null
  const both = [finra_expires_bd, ca_expires_bd].filter((x): x is number => x !== null)
  return { expires_bd: both.length ? Math.min(...both) : null, finra_expires_bd, ca_expires_bd }
}

export const holdExpiryBd = (cls: CaseClass, regime: Regime, hold: Pick<HoldState, 'stage' | 'placed_bd'>, caExt = false) =>
  holdClocks(cls, regime, hold, caExt).expires_bd

export const day0Of = (f: CaseFixture) => effectiveDay0(f.event.requested_at_utc).day0

function status(scrub: number, due: number | null, met: boolean, suppressed = false): ObligationStatus {
  if (met) return 'MET'
  if (suppressed) return 'SUPPRESSED'
  if (due === null) return 'NOT_TRIGGERED'
  if (scrub > due) return 'EXPIRED'
  if (due - scrub <= DUE_SOON_BD) return 'DUE_SOON'
  return 'OPEN'
}

export function computeObligations(f: CaseFixture, s: CaseState): Obligation[] {
  if (classifyCase(f, s.regime) !== 'SPECIFIED_ADULT_EXPLOITATION_HOLD') return []
  const { finra, ca } = regimeRails(s.regime)
  const day0 = day0Of(f)
  const placed = s.hold.stage === 'NONE' ? null : s.hold.placed_bd
  const released = s.released !== null
  const suppressed = s.tc.status === 'SUPPRESSED'
  const clocks = holdClocks('SPECIFIED_ADULT_EXPLOITATION_HOLD', s.regime, s.hold, s.ca_extension_requested_by !== null)
  const out: Obligation[] = []
  const push = (o: Omit<Obligation, 'due_date' | 'status'>, met: boolean, sup = false) =>
    out.push({ ...o, due_date: o.due_bd === null ? null : addBusinessDays(day0, o.due_bd), status: status(s.scrub_bd, o.due_bd, met, sup) })
  const after = (n: number) => (placed === null ? null : placed + n)

  if (finra) {
    const c = STATUTES.FINRA_2165.citation
    push(
      { id: 'finra2165_notify_parties', rule_id: 'FINRA_2165', label: 'Notify all parties authorized on the account of the hold', anchor: 'HOLD_PLACED', unit: 'BUSINESS_DAY', due_bd: after(P2165.notify_bd), citation: `${c}(b)(1)(B)` },
      s.parties_notified_bd !== null,
    )
    if (f.trusted_contact)
      push(
        { id: 'finra2165_notify_tc', rule_id: 'FINRA_2165', label: `Notify the Trusted Contact (${f.trusted_contact.name}) of the hold`, anchor: 'HOLD_PLACED', unit: 'BUSINESS_DAY', due_bd: after(P2165.notify_bd), citation: `${c}(b)(1)(B)` },
        s.tc.status === 'NOTIFIED',
        suppressed,
      )
    push(
      { id: 'finra2165_hold_expiry', rule_id: 'FINRA_2165', label: 'FINRA hold expires unless extended or released', anchor: 'HOLD_PLACED', unit: 'BUSINESS_DAY', due_bd: clocks.finra_expires_bd, citation: `${c}(b)(2)–(4)` },
      released,
    )
  }

  if (ca) {
    const c = STATUTES.CA_WIC_15630_2.citation
    const reports = s.agency_reports
    const first = reports.length ? reports[0].sim_bd : null
    push(
      { id: 'ca15630_2_report_initial', rule_id: 'CA_WIC_15630_2', label: 'Report suspected financial abuse by phone or confidential internet tool', anchor: 'HOLD_PLACED', unit: 'IMMEDIATE', due_bd: placed, citation: `${c}(b)(1)` },
      first !== null,
    )
    // A suppressed Trusted Contact notice escalates: the written report is due immediately.
    push(
      {
        id: 'ca15630_2_written_report',
        rule_id: 'CA_WIC_15630_2',
        label: 'Written report to APS, local law enforcement and the DFPI',
        anchor: 'REPORT',
        unit: first === null && suppressed ? 'IMMEDIATE' : 'WORKING_DAY',
        due_bd: first !== null ? first + PCA.written_report_wd : suppressed ? s.tc.sim_bd : null,
        citation: `${c}(b)(1)`,
      },
      s.written_report_filed_bd !== null,
    )
    push(
      { id: 'ca15630_2_notify_parties', rule_id: 'CA_WIC_15630_2', label: 'Written notice of the delay and the reason to all parties authorized on the account', anchor: 'HOLD_PLACED', unit: 'BUSINESS_DAY', due_bd: after(PCA.notify_parties_bd), citation: `${c}(j)(1)(B)` },
      s.parties_notified_bd !== null,
    )
    const agencies = new Set(reports.map((r) => r.agency))
    push(
      { id: 'ca15630_2_notify_agencies', rule_id: 'CA_WIC_15630_2', label: 'Notify APS, local law enforcement and the DFPI of the delay', anchor: 'HOLD_PLACED', unit: 'BUSINESS_DAY', due_bd: after(PCA.notify_agencies_bd), citation: `${c}(j)(1)(C)` },
      agencies.has('APS') && agencies.has('LAW_ENFORCEMENT') && agencies.has('DFPI'),
    )
    push(
      {
        id: 'ca15630_2_delay_expiry',
        rule_id: 'CA_WIC_15630_2',
        label: s.ca_extension_requested_by ? 'CA delay expires (extended on agency request)' : 'CA delay expires; only APS, law enforcement or the DFPI can ask to extend it',
        anchor: 'HOLD_PLACED',
        unit: 'BUSINESS_DAY',
        due_bd: clocks.ca_expires_bd,
        citation: `${c}(j)(2)(B)`,
      },
      released,
    )
  } else if (finra && suppressed) {
    push(
      { id: 'escalation_agency_report', rule_id: 'FINRA_2165', label: 'Trusted Contact notice suppressed: report to a state agency or law enforcement now', anchor: 'HOLD_PLACED', unit: 'IMMEDIATE', due_bd: s.tc.sim_bd, citation: `Firm escalation practice (${STATUTES.FINRA_2165.citation} does not require it)` },
      s.agency_reports.length > 0,
    )
  }
  return out
}

export function nextBindingDeadline(obligations: Obligation[]): Obligation | null {
  let best: Obligation | null = null
  for (const o of obligations) {
    if (o.due_bd === null || !['OPEN', 'DUE_SOON', 'EXPIRED'].includes(o.status)) continue
    if (best === null || o.due_bd < (best.due_bd as number)) best = o
  }
  return best
}

export function structuringAggregate(f: CaseFixture, s: CaseState) {
  if (!s.structuring_on || !f.structuring) return null
  const { transfers, window_bd, firm_callback_threshold_usd } = f.structuring
  const aggregate_usd = transfers.reduce((sum, t) => sum + t.amount_usd, 0)
  const account_count = new Set(transfers.map((t) => t.account)).size
  const rails = [...new Set(transfers.map((t) => t.rail))]
  const all_under_threshold = transfers.every((t) => t.amount_usd < firm_callback_threshold_usd)
  return {
    count: transfers.length,
    transfers,
    account_count,
    rails,
    aggregate_usd,
    window_bd,
    threshold_usd: firm_callback_threshold_usd,
    all_under_threshold,
    flagged: all_under_threshold && aggregate_usd >= firm_callback_threshold_usd,
  }
}

export function trailingMultiple(f: CaseFixture): number | null {
  const m = f.event.trailing_12mo_median_disbursement_usd
  return m ? f.event.amount_usd / m : null
}
