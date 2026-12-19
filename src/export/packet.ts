// Exam packet + ledger CSV. Pure functions; every timestamp leaves here as Pacific Time text.
import { BRAND } from '../brand'
import { formatDateInt, formatIsoPT } from '../format'
import { SIGNAL_UNAVAILABLE, type DraftContext } from '../drafts/templates'
import type { ChainVerdict, LedgerEntry, ObligationStatus, Role } from '../types'

export const TRUTH_LABELS = ['Synthetic Case Fixtures', 'Browser-Local Prototype', 'Mock Identity Signal', 'Zero External Writes'] as const

const APPROVAL_ACTIONS = new Set(['APPROVE_RELEASE', 'CLEAR_GATE', 'SUPPRESS_TC_NOTICE', 'PLACE_HOLD', 'CCO_ESCALATE'])
const isApproval = (action: string) => APPROVAL_ACTIONS.has(action) || action.startsWith('EXTEND_')

export interface ExamPacket {
  cover: {
    product: string
    case_id: string
    case_title: string
    client_display_name: string
    case_class: string
    regime: string
    status: { hold_stage: string; released: boolean; tampered: boolean; tc_status: string }
    generated_at_pt: string
    truth_labels: string[]
  }
  rule_matrix: Array<{ citation: string; version: string; effective_date: string; applies_to: string[]; source_url: string; summary: string }>
  statutory_timeline: Array<{ id: string; label: string; citation: string; due_bd: number | null; due_date_pt: string | null; status: ObligationStatus }>
  trusted_contact_disposition: { on_file: string | null; status: string; rationale: string | null; by: Role | null; sim_bd: number | null }
  signal_snapshot: { provider: string; status: string; risk_band: string; explain_codes: string[] } | { status: typeof SIGNAL_UNAVAILABLE }
  approvals: Array<{
    seq: number
    action: string
    role: Role
    actor_name: string
    outcome: string
    rationale: string
    sim_bd: number
    at_pt: string
    timestamp_pt: string
  }>
  ledger_summary: { length: number; root_sha256: string | null; verdict: ChainVerdict }
}

export function buildExamPacket(
  input: DraftContext & { ledger: LedgerEntry[]; verdict: ChainVerdict; generated_at_utc: string },
): ExamPacket {
  const { fixture: f, state: s, ledger } = input
  const sig = s.signal
  return {
    cover: {
      product: `${BRAND.name} (${BRAND.expansion})`,
      case_id: f.id,
      case_title: f.title,
      client_display_name: f.client.display_name,
      case_class: input.caseClass,
      regime: s.regime,
      status: { hold_stage: s.hold.stage, released: s.released !== null, tampered: s.tampered, tc_status: s.tc.status },
      generated_at_pt: formatIsoPT(input.generated_at_utc),
      truth_labels: [...TRUTH_LABELS],
    },
    rule_matrix: input.rules.map((r) => ({
      citation: r.citation,
      version: r.version,
      effective_date: r.effective_date,
      applies_to: r.applies_to,
      source_url: r.source_url,
      summary: r.summary,
    })),
    statutory_timeline: input.obligations.map((o) => ({
      id: o.id,
      label: o.label,
      citation: o.citation,
      due_bd: o.due_bd,
      due_date_pt: o.due_date === null ? null : formatDateInt(o.due_date),
      status: o.status,
    })),
    trusted_contact_disposition: {
      on_file: f.trusted_contact ? `${f.trusted_contact.name} (${f.trusted_contact.relationship})` : null,
      status: s.tc.status,
      rationale: s.tc.rationale,
      by: s.tc.by,
      sim_bd: s.tc.sim_bd,
    },
    signal_snapshot:
      !sig || sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE'
        ? { status: SIGNAL_UNAVAILABLE }
        : { provider: sig.provider, status: sig.status, risk_band: sig.risk_band, explain_codes: sig.explain_codes },
    approvals: ledger
      .filter((e) => isApproval(e.action))
      .map((e) => ({
        seq: e.seq,
        action: e.action,
        role: e.actor_role,
        actor_name: e.actor_name,
        outcome: e.outcome,
        rationale: e.rationale,
        rationale_source: e.detail.rationale_source ?? null,
        sim_bd: e.sim_bd,
        at_pt: formatIsoPT(e.at_utc),
        timestamp_pt: e.timestamp_pt,
      })),
    ledger_summary: { length: ledger.length, root_sha256: ledger[ledger.length - 1]?.entry_hash ?? null, verdict: input.verdict },
  }
}

export const packetToJson = (packet: ExamPacket): string => JSON.stringify(packet, null, 2)

const CSV_HEADER = [
  'seq', 'at_pt', 'sim_bd', 'case_id', 'actor_role', 'actor_name', 'action', 'outcome', 'rationale', 'timestamp_pt', 'detail_json', 'prev_hash', 'entry_hash',
]

const cell = (v: string | number) => {
  const t = String(v)
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

/** RFC 4180: CRLF line endings, fields with comma/quote/newline quoted, inner quotes doubled. */
export function ledgerToCsv(entries: LedgerEntry[]): string {
  const rows = entries.map((e) =>
    [
      e.seq, formatIsoPT(e.at_utc), e.sim_bd, e.case_id, e.actor_role, e.actor_name, e.action, e.outcome,
      e.rationale, e.timestamp_pt, JSON.stringify(e.detail), e.prev_hash, e.entry_hash,
    ].map(cell).join(','),
  )
  return [CSV_HEADER.join(','), ...rows].join('\r\n') + '\r\n'
}
