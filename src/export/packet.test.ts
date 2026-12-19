import { describe, expect, it } from 'vitest'
import type { LedgerEntry } from '../types'
import { ctx } from '../drafts/testCtx'
import { buildExamPacket, ledgerToCsv, packetToJson } from './packet'

const RAW_UTC = /\d{2}:\d{2}(:\d{2})?(\.\d+)?Z\b/

function entry(seq: number, action: string, detail: LedgerEntry['detail'], prev: string, rationale = `Reason ${seq}.`): LedgerEntry {
  return {
    seq,
    at_utc: `2026-12-17T1${seq}:05:00.000Z`,
    sim_bd: seq,
    case_id: 'C01',
    actor_role: 'REGISTERED_PRINCIPAL_24',
    actor_name: 'Marcus Ilunga',
    action,
    outcome: 'APPLIED',
    rationale,
    timestamp_pt: `Thu Dec 17, 2026 · ${seq + 2}:05 AM PT`,
    detail,
    prev_hash: prev,
    entry_hash: String(seq + 1).repeat(64),
  }
}

const ledger: LedgerEntry[] = [
  entry(0, 'PLACE_HOLD', {}, '0'.repeat(64)),
  entry(1, 'ACK_RULE', { rule_id: 'FINRA_2165' }, '1'.repeat(64)),
  entry(2, 'SUPPRESS_TC_NOTICE', { note: 'a, "b"' }, '2'.repeat(64), 'Contact named, "per client", on\nthe wire'),
  entry(3, 'EXTEND_INTERNAL_REVIEW', {}, '3'.repeat(64)),
]

const input = () => ({
  ...ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD'),
  ledger,
  verdict: { ok: true as const, head_hash: ledger[3].entry_hash, length: 4 },
  generated_at_utc: '2026-12-18T19:30:00.000Z',
})

// Minimal RFC-4180 reader for the round-trip check.
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let f = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (f += '"'), i++
      else if (ch === '"') q = false
      else f += ch
    } else if (ch === '"') q = true
    else if (ch === ',') row.push(f), (f = '')
    else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(f), rows.push(row), (row = []), (f = ''), i++
    } else f += ch
  }
  if (f || row.length) row.push(f), rows.push(row)
  return rows
}

describe('exam packet', () => {
  it('has the truth labels, PT timestamps and root = last entry hash', () => {
    const p = buildExamPacket(input())
    expect(p.cover.truth_labels).toEqual(['Synthetic Case Fixtures', 'Browser-Local Prototype', 'Mock Identity Signal', 'Zero External Writes'])
    expect(p.cover.product).toContain('IGO')
    expect(p.cover.generated_at_pt).toContain('PT')
    expect(p.ledger_summary.root_sha256).toBe(ledger[ledger.length - 1].entry_hash)
    expect(p.ledger_summary.length).toBe(4)
    expect(p.rule_matrix.map((r) => r.citation)).toContain('FINRA Rule 2165')
    expect(p.approvals.map((a) => a.action)).toEqual(['PLACE_HOLD', 'SUPPRESS_TC_NOTICE', 'EXTEND_INTERNAL_REVIEW'])
    expect(p.approvals[1]).toMatchObject({ actor_name: 'Marcus Ilunga', rationale: ledger[2].rationale, timestamp_pt: ledger[2].timestamp_pt })
    expect(p.statutory_timeline[0].due_date_pt).toBe('Fri Dec 18, 2026')
    const json = packetToJson(p)
    expect(JSON.parse(json).cover.case_id).toBe('C01')
    expect(json).not.toMatch(RAW_UTC)
    expect(json).not.toContain('UTC')
  })

  it('empty ledger gives a null root', () => {
    const p = buildExamPacket({ ...input(), ledger: [], verdict: { ok: true, head_hash: '0'.repeat(64), length: 0 } })
    expect(p.ledger_summary.root_sha256).toBeNull()
  })

  it('CSV quotes comma, quote and newline and round-trips', () => {
    const csv = ledgerToCsv(ledger)
    expect(csv).not.toMatch(RAW_UTC)
    const rows = parseCsv(csv)
    const head = ['seq', 'at_pt', 'sim_bd', 'case_id', 'actor_role', 'actor_name', 'action', 'outcome', 'rationale', 'timestamp_pt', 'detail_json', 'prev_hash', 'entry_hash']
    expect(rows[0]).toEqual(head)
    expect(rows).toHaveLength(5)
    const row = Object.fromEntries(head.map((h, i) => [h, rows[3][i]]))
    expect(JSON.parse(row.detail_json)).toEqual(ledger[2].detail)
    expect(row).toMatchObject({ actor_name: 'Marcus Ilunga', rationale: ledger[2].rationale, timestamp_pt: ledger[2].timestamp_pt, entry_hash: ledger[2].entry_hash })
    expect(rows[1][1]).toContain('PT')
  })
})
