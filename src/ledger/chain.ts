import type { ChainVerdict, LedgerDraft, LedgerEntry } from '../types'

export const GENESIS = '0'.repeat(64)

export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(v)
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

const draftOf = (e: LedgerDraft): LedgerDraft => ({
  seq: e.seq,
  at_utc: e.at_utc,
  sim_bd: e.sim_bd,
  case_id: e.case_id,
  actor_role: e.actor_role,
  actor_name: e.actor_name,
  action: e.action,
  outcome: e.outcome,
  rationale: e.rationale,
  timestamp_pt: e.timestamp_pt,
  detail: e.detail,
})

const hashEntry = (draft: LedgerDraft, prev_hash: string) => sha256Hex(canonicalJson({ ...draftOf(draft), prev_hash }))

/** Seals every draft not yet in `existing`, in seq order, and returns the full chain. */
export async function sealDrafts(drafts: LedgerDraft[], existing: LedgerEntry[]): Promise<LedgerEntry[]> {
  const out = [...existing]
  for (const d of [...drafts].sort((a, b) => a.seq - b.seq)) {
    if (d.seq < out.length) continue
    const prev_hash = out.length ? out[out.length - 1].entry_hash : GENESIS
    out.push({ ...draftOf(d), prev_hash, entry_hash: await hashEntry(d, prev_hash) })
  }
  return out
}

export async function verifyChain(entries: LedgerEntry[]): Promise<ChainVerdict> {
  let prev = GENESIS
  for (const e of entries) {
    if (e.prev_hash !== prev) return { ok: false, broken_seq: e.seq, expected_hash: prev, found_hash: e.prev_hash }
    const recomputed = await hashEntry(e, e.prev_hash)
    if (recomputed !== e.entry_hash) return { ok: false, broken_seq: e.seq, expected_hash: recomputed, found_hash: e.entry_hash }
    prev = e.entry_hash
  }
  return { ok: true, head_hash: prev, length: entries.length }
}

/** Changes exactly one character of the entry's rationale, leaving the stored hashes untouched (Tamper Test). */
export function tamperOneChar(entries: LedgerEntry[], seq: number): LedgerEntry[] {
  return entries.map((e) => {
    if (e.seq !== seq) return e
    const c = e.rationale[0]
    return { ...e, rationale: (c === 'X' ? 'Y' : 'X') + e.rationale.slice(1) }
  })
}

export const tamperEntryForTest = tamperOneChar
