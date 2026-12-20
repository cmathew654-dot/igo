// Copy-only draft generators. Nothing here sends, posts or stores anything; a human reviews and sends.
import { formatDateInt, formatIsoPT, usd } from '../format'
import { addBusinessDays } from '../rules/calendar'
import { day0Of } from '../rules/engine'
import type { CaseClass, CaseFixture, CaseState, Obligation, StatuteRule } from '../types'

export interface DraftContext {
  fixture: CaseFixture
  state: CaseState
  caseClass: CaseClass
  rules: StatuteRule[]
  obligations: Obligation[]
}

export type DraftKind = 'CLIENT_HOLD_NOTICE' | 'TC_CALL_SCRIPT' | 'COMPLIANCE_MEMO' | 'WRITTEN_REPORT_WORKSHEET'

/** Ordered tab list, including kinds that may be not applicable for a case. */
export const DRAFT_KINDS: DraftKind[] = ['CLIENT_HOLD_NOTICE', 'TC_CALL_SCRIPT', 'COMPLIANCE_MEMO', 'WRITTEN_REPORT_WORKSHEET']

export const DRAFT_BANNER = '[DRAFT — HUMAN REVIEW REQUIRED BEFORE SENDING]'

export interface Draft {
  kind: DraftKind
  title: string
  banner: typeof DRAFT_BANNER
  body: string
  applicable: boolean
  not_applicable_reason?: string
}

const SIGNATURE = ['Sincerely,', '', '[Registered Principal name]', '[Title], [Firm name]', '[Phone number from the firm directory]']

export const SIGNAL_UNAVAILABLE = 'IDENTITY_SIGNAL_UNAVAILABLE — MANUAL_REVIEW_REQUIRED'

const draft = (kind: DraftKind, title: string, lines: string[]): Draft => ({
  kind,
  title,
  banner: DRAFT_BANNER,
  body: [DRAFT_BANNER, '', ...lines].join('\n'),
  applicable: true,
})

const notApplicable = (kind: DraftKind, title: string, reason: string): Draft => ({
  kind,
  title,
  banner: DRAFT_BANNER,
  body: `${DRAFT_BANNER}\n\nNot applicable: ${reason}`,
  applicable: false,
  not_applicable_reason: reason,
})

const list = (items: string[]) => items.map((s) => `  - ${s}`)

const dueText = (o: Obligation) =>
  o.due_date !== null ? formatDateInt(o.due_date) : o.due_bd !== null ? `business day ${o.due_bd}` : 'no fixed date'

// Engine obligation ids for hold clocks end in 'expiry' (finra2165_hold_expiry, ca15630_2_delay_expiry).
const holdEndDate = (ctx: DraftContext) => {
  const dates = ctx.obligations.filter((o) => o.id.endsWith('expiry') && o.due_date !== null).map((o) => o.due_date as number)
  return dates.length ? Math.min(...dates) : null
}

const outstandingDocs = (ctx: DraftContext) =>
  ctx.fixture.gates.filter((g) => g.kind === 'DOCUMENT' && !ctx.state.gates_cleared[g.id]).map((g) => g.label)

const HOLD_AUTHORITIES = new Set(['FINRA_2165', 'CA_WIC_15630_2'])

// § 15630.1 covers banks and credit unions only; broker-dealers and advisers report under § 15630.2(b).
const hasCaRule = (ctx: DraftContext) => ctx.rules.some((r) => r.id === 'CA_WIC_15630_2')

function holdNotice(ctx: DraftContext): Draft {
  const kind = 'CLIENT_HOLD_NOTICE'
  const { client, event } = ctx.fixture
  const received = formatIsoPT(event.requested_at_utc)

  switch (ctx.caseClass) {
    case 'ADULT_65_PLUS_INFO_ONLY':
      return notApplicable(kind, 'Client hold notice', 'No hold is in place for this case; it is informational only, so there is nothing to notify.')

    case 'SPECIFIED_ADULT_EXPLOITATION_HOLD': {
      // A client letter may be read by the exploiter: cite only the hold authorities, never reporting duties.
      const cited = ctx.rules.filter((r) => HOLD_AUTHORITIES.has(r.id))
      const end = holdEndDate(ctx)
      const placed = ctx.state.hold.stage !== 'NONE'
      return draft(kind, placed ? 'Notice of temporary hold on a disbursement' : 'Draft notice: temporary hold (not yet placed)', [
        `Dear ${client.display_name} (or authorized party on the account),`,
        '',
        placed
          ? `On ${received} we received a request to send ${usd(event.amount_usd)} to ${event.counterparty}. We have placed a temporary hold on this disbursement while we review it.`
          : `On ${received} we received a request to send ${usd(event.amount_usd)} to ${event.counterparty}. We are placing a temporary hold on this disbursement while we review it.`,
        '',
        `We are taking this step under ${cited.map((r) => r.citation).join(' and ')}. ${cited.length > 1 ? 'These rules allow' : 'This rule allows'} a firm to pause a disbursement for a short time when it has reason to believe an account holder may be at risk of financial exploitation. The hold does not close or freeze the account, and your other holdings are not affected.`,
        '',
        end !== null
          ? `The hold is temporary. It is scheduled to end on ${formatDateInt(end)}, unless extended as the rules permit.`
          : 'The hold is temporary and can be extended only as the rules permit.',
        ...(hasCaRule(ctx)
          ? ['', 'As California law requires, we are sending this notice to the parties authorized on the account, except anyone reasonably believed to be involved in the suspected financial exploitation.']
          : []),
        '',
        'If you made this request and want to talk it through, or if you did not make it, please call us at the number printed on your account statement. Please do not use contact details from any recent email or text about this transfer.',
        '',
        ...SIGNATURE,
      ])
    }

    case 'NON_2165_ESTATE_HOLD': {
      const docs = outstandingDocs(ctx)
      return draft(kind, 'Estate request: documents and review status', [
        `To the personal representative and heirs of the estate of ${client.display_name},`,
        '',
        `Thank you for your request received on ${received}, which concerns ${usd(event.amount_usd)} held in the account. We are sorry for your loss.`,
        '',
        'Your request is pending Counsel review of governing documents. Until that review is complete we cannot act on any instruction to distribute, transfer or re-register these assets, and this letter does not take a position on how they will be distributed.',
        '',
        ...(docs.length
          ? ['To move the review forward, please send us the following:', ...list(docs)]
          : ['We have received the documents we asked for. Counsel is reviewing them now.']),
        '',
        'You can send documents through the secure upload link we provided or by mail to the address on the account statement. Please call us with any questions.',
        '',
        ...SIGNATURE,
      ])
    }

    case 'ATO_FRAUD_OPS_HOLD': {
      const changed = ctx.fixture.delta.filter((d) => d.changed).map((d) => d.field)
      return draft(kind, 'Transfer paused pending verification', [
        `Dear ${client.display_name},`,
        '',
        `On ${received} we received a request to move ${usd(event.amount_usd)} out of your account. We have paused this transfer until we can verify it with you.`,
        '',
        ...(changed.length
          ? ['We noticed recent changes to the following details on your account:', ...list(changed), '']
          : []),
        'To protect you, we will verify this request only through the contact details we held for you before the recent changes. We will not use any phone number, email or address that was added or changed recently. If you did not make these changes, please call us at the number printed on your account statement.',
        '',
        'The transfer stays paused until verification is complete. Nothing else in your account has changed.',
        '',
        ...SIGNATURE,
      ])
    }
  }
}

function tcScript(ctx: DraftContext): Draft {
  const kind = 'TC_CALL_SCRIPT'
  const title = 'Trusted Contact call script'
  const tc = ctx.fixture.trusted_contact
  if (!tc) return notApplicable(kind, title, 'No Trusted Contact is on file for this client.')
  if (ctx.state.tc.status === 'SUPPRESSED') {
    return notApplicable(
      kind,
      title,
      `Trusted Contact notice suppressed: the contact is reasonably believed to be involved in the suspected financial exploitation. Rationale on file: "${ctx.state.tc.rationale ?? ''}"`,
    )
  }
  const { client } = ctx.fixture
  return draft(kind, title, [
    `Call to ${tc.name} (${tc.relationship}), Trusted Contact on file since ${tc.on_file_year}, regarding ${client.display_name}.`,
    '',
    'Purpose of the call: the client named you as a Trusted Contact. We may reach out to a Trusted Contact to address possible financial exploitation, and to confirm the client’s current contact information, health status, and the identity of any legal guardian, executor, trustee or holder of a power of attorney.',
    '',
    'Script:',
    `  1. "Hello, this is [your name] from [firm name]. I am calling because ${client.display_name} listed you as a Trusted Contact on their account."`,
    '  2. "A Trusted Contact is someone we can call if we have concerns about a client’s wellbeing or account activity. You do not have authority over the account, and we will not share account details with you."',
    `  3. "We have some concerns about recent activity and have paused a request while we review it. Have you been in touch with ${client.display_name} recently?"`,
    '  4. Confirm the client’s current phone number and address. Ask whether the client has a legal guardian, executor, trustee or power of attorney, and note any names given.',
    '  5. Ask whether the contact is aware of anyone new who has been helping the client with finances or pressing the client for money.',
    '  6. "Thank you. If you think of anything else, please call us at [firm phone number]."',
    '',
    'Do not disclose: account balances, holdings, the amount or recipient of the paused request, or any other transaction detail beyond what is needed to explain the concern.',
    '',
    'After the call: record the date, time (PT), who you spoke with and what they said in the case notes.',
  ])
}

const EVENT_TEXT: Record<string, string> = {
  THIRD_PARTY_WIRE: 'Third-party wire',
  FIRST_PARTY_ESCROW_WIRE: 'Escrow wire',
  ESTATE_DISTRIBUTION_REQUEST: 'Estate distribution request',
  FULL_ACAT_OUT: 'Full ACAT transfer',
}
const CLASS_TEXT: Record<string, string> = {
  SPECIFIED_ADULT_EXPLOITATION_HOLD: 'Specified-adult exploitation hold',
  NON_2165_ESTATE_HOLD: 'Estate hold (not FINRA 2165)',
  ATO_FRAUD_OPS_HOLD: 'Account-takeover ops hold',
  ADULT_65_PLUS_INFO_ONLY: 'Adult 65+ (informational only)',
}
const REGIME_TEXT: Record<string, string> = {
  DUAL_REG_BD_CA: 'Dual registrant (FINRA BD + CA RIA)',
  BROKER_DEALER_FINRA: 'FINRA broker-dealer',
  STANDALONE_RIA_CA: 'Standalone CA RIA',
}
const STAGE_TEXT: Record<string, string> = {
  NONE: 'No hold placed',
  INITIAL: 'Initial hold active',
  INTERNAL_EXTENSION: 'Internal review extension',
  AGENCY_EXTENSION: 'Agency-reported extension',
  RELEASED: 'Released',
}
const OB_TEXT: Record<string, string> = {
  NOT_TRIGGERED: 'Starts at hold',
  OPEN: 'Open',
  DUE_SOON: 'Due soon',
  MET: 'Done',
  SUPPRESSED: 'Withheld',
  EXPIRED: 'Expired',
}
const TC_TEXT: Record<string, string> = { PENDING: 'Not yet notified', NOTIFIED: 'Notified', SUPPRESSED: 'Notice withheld' }

function memo(ctx: DraftContext): Draft {
  const { fixture: f, state: s } = ctx
  const sig = s.signal
  const signalLine =
    !sig || sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE'
      ? 'Identity check unavailable — manual review required'
      : `Risk band: ${sig.risk_band.toLowerCase()} (phone tenure ${sig.phone_tenure_days ?? '—'}d, email age ${sig.email_age_days ?? '—'}d)`
  const tc = f.trusted_contact
    ? `${f.trusted_contact.name} (${f.trusted_contact.relationship}): ${TC_TEXT[s.tc.status] ?? s.tc.status}` +
      (s.tc.rationale ? `. Rationale: ${s.tc.rationale}` : '') +
      (s.tc.by ? `. By ${s.tc.by} on business day ${s.tc.sim_bd}` : '')
    : 'No Trusted Contact on file'
  const h = s.hold
  const day0 = day0Of(f)
  const bdDate = (bd: number | null) => (bd === null ? 'not set' : `${formatDateInt(addBusinessDays(day0, bd))} (business day ${bd})`)
  return draft('COMPLIANCE_MEMO', `Compliance memo: ${f.id} ${f.title}`, [
    'INTERNAL — COMPLIANCE MEMO',
    `Case: ${f.id}, ${f.title}`,
    `Client: ${f.client.display_name}, age ${f.client.ages.join(' / ')}, ${f.client.profile_note}`,
    `Classification: ${CLASS_TEXT[ctx.caseClass] ?? ctx.caseClass}`,
    `Firm regime: ${REGIME_TEXT[s.regime] ?? s.regime}`,
    '',
    'Summary',
    `  Request received ${formatIsoPT(f.event.requested_at_utc)}: ${EVENT_TEXT[f.event.type] ?? f.event.type} of ${usd(f.event.amount_usd)} to ${f.event.counterparty} (${f.event.counterparty_detail}).` +
      (f.event.trailing_12mo_median_disbursement_usd !== null
        ? ` Trailing 12-month median disbursement: ${usd(f.event.trailing_12mo_median_disbursement_usd)}.`
        : ''),
    '',
    'Red flags',
    ...list(f.red_flags.length ? f.red_flags : ['None recorded']),
    '',
    'Applicable rules',
    ...list(ctx.rules.map((r) => `${r.citation}: ${r.summary}`)),
    '',
    'Obligations',
    ...list(ctx.obligations.length ? ctx.obligations.map((o) => `${o.label} [${o.citation}]: due ${dueText(o)}; ${OB_TEXT[o.status] ?? o.status}`) : ['None triggered']),
    '',
    'Trusted Contact disposition',
    `  ${tc}`,
    '',
    'Identity check',
    `  ${signalLine}`,
    '',
    'Hold',
    `  Status: ${STAGE_TEXT[h.stage] ?? h.stage}` +
      (s.released ? `; released on ${formatDateInt(addBusinessDays(day0, s.released.sim_bd))}` : ''),
    `  Hold placed: ${bdDate(h.placed_bd)}`,
    `  FINRA expiry: ${bdDate(h.finra_expires_bd)}`,
    `  CA expiry: ${bdDate(h.ca_expires_bd)}`,
    `  Binding expiry: ${bdDate(h.expires_bd)}`,
    '',
    'Prepared by: [name], [role]    Reviewed by: [Registered Principal]',
  ])
}

function writtenReport(ctx: DraftContext): Draft {
  const kind = 'WRITTEN_REPORT_WORKSHEET'
  const title = 'Written report worksheet (CA WIC § 15630.2(b))'
  if (!hasCaRule(ctx)) return notApplicable(kind, title, 'California Welfare and Institutions Code § 15630.2 does not apply to this case under the selected regime.')
  const { client, event } = ctx.fixture
  const filed = ctx.state.written_report_filed_bd
  return draft(kind, title, [
    'This is a worksheet to prepare the official form. It is not the form itself.',
    `Reporting basis: ${ctx.rules.filter((r) => r.id === 'CA_WIC_15630_2').map((r) => r.citation).join('; ')}`,
    'Timing: report by phone or through the confidential internet reporting tool immediately, then send a written report within 2 working days to all three recipients below.',
    "CDSS SOC 342 is the § 15630.1 form for banks and credit unions. Confirm with counsel whether to file on a CDSS form or through the county's confidential internet reporting tool.",
    '',
    'Recipients (all three)',
    '  - County Adult Protective Services (APS)',
    '  - Local law enforcement agency',
    '  - California Department of Financial Protection and Innovation (DFPI)',
    '',
    'A. Victim',
    `  Name: ${client.display_name}`,
    `  Age: ${client.ages.join(' / ')}`,
    `  State of residence: ${client.state}`,
    `  Notes: ${client.profile_note}${client.impairment_flag ? '; possible diminished capacity noted' : ''}`,
    '  Address and phone: [from the client record]',
    '',
    'B. Suspected abuser (if known)',
    `  Name or entity: ${event.counterparty}`,
    `  Details: ${event.counterparty_detail}`,
    '  Relationship to victim: [unknown unless confirmed]',
    '',
    'C. Description of suspected financial abuse',
    `  Requested ${EVENT_TEXT[event.type] ?? event.type} received ${formatIsoPT(event.requested_at_utc)}.`,
    ...list(ctx.fixture.red_flags),
    '',
    'D. Amounts',
    `  Amount requested: ${usd(event.amount_usd)}`,
    ...(event.trailing_12mo_median_disbursement_usd !== null
      ? [`  Trailing 12-month median disbursement: ${usd(event.trailing_12mo_median_disbursement_usd)}`]
      : []),
    `  Status: ${STAGE_TEXT[ctx.state.hold.stage] ?? ctx.state.hold.stage}`,
    '',
    'E. Reporting party',
    '  Name: [mandated reporter name]',
    '  Title and firm: [title], [firm name]',
    '  Phone: [firm phone number]',
    `  Date of report: [date]${filed !== null ? ` (logged as filed on business day ${filed})` : ''}`,
  ])
}

export function renderDraft(kind: DraftKind, ctx: DraftContext): Draft {
  switch (kind) {
    case 'CLIENT_HOLD_NOTICE':
      return holdNotice(ctx)
    case 'TC_CALL_SCRIPT':
      return tcScript(ctx)
    case 'COMPLIANCE_MEMO':
      return memo(ctx)
    case 'WRITTEN_REPORT_WORKSHEET':
      return writtenReport(ctx)
  }
}

export function availableDrafts(ctx: DraftContext): DraftKind[] {
  return DRAFT_KINDS.filter((k) => renderDraft(k, ctx).applicable)
}
