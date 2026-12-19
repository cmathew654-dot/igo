import { describe, it, expect } from 'vitest'
import type { LedgerDraft } from '../types'
import { GENESIS, canonicalJson, sealDrafts, tamperEntryForTest, tamperOneChar, verifyChain } from './chain'

const ACTIONS = ['CASE_OPENED', 'PLACE_HOLD', 'CLEAR_GATE', 'NOTIFY_TRUSTED_CONTACT', 'APPROVE_RELEASE', 'ACK_RULE', 'EXTEND_INTERNAL_REVIEW', 'CCO_ESCALATE']
const drafts: LedgerDraft[] = ACTIONS.map((action, seq) => ({
  seq,
  at_utc: '2026-12-17T18:00:00.000Z',
  sim_bd: seq,
  case_id: 'C01',
  actor_role: 'OPS_ANALYST',
  actor_name: 'Dana Whitfield',
  action,
  outcome: 'APPLIED',
  rationale: `Reason for entry ${seq}.`,
  timestamp_pt: 'Thu Dec 17, 2026 · 10:00 AM PT',
  detail: { note: `entry ${seq}`, ok: true, n: null },
}))
const five = drafts.slice(0, 5)

describe('ledger chain', () => {
  it('sorts keys canonically', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}')
  })

  it('a 5-entry chain verifies', async () => {
    const chain = await sealDrafts(five, [])
    expect(chain).toHaveLength(5)
    expect(chain[0].prev_hash).toBe(GENESIS)
    expect(chain[3].prev_hash).toBe(chain[2].entry_hash)
    expect(await verifyChain(chain)).toEqual({ ok: true, head_hash: chain[4].entry_hash, length: 5 })
  })

  it('appends to an existing chain', async () => {
    const first = await sealDrafts(five.slice(0, 2), [])
    const all = await sealDrafts(five, first)
    expect(all).toEqual(await sealDrafts(five, []))
  })

  it('hashes actor_name, rationale and timestamp_pt', async () => {
    const [a] = await sealDrafts(five.slice(0, 1), [])
    for (const k of ['actor_name', 'rationale', 'timestamp_pt'] as const) {
      const [b] = await sealDrafts([{ ...five[0], [k]: five[0][k] + '.' }], [])
      expect(b.entry_hash).not.toBe(a.entry_hash)
    }
  })

  it('an 8-entry chain: one changed rationale character at seq 3 breaks it at seq 3', async () => {
    const chain = await sealDrafts(drafts, [])
    expect(await verifyChain(chain)).toMatchObject({ ok: true, length: 8 })
    const bad = tamperOneChar(chain, 3)
    expect(tamperEntryForTest).toBe(tamperOneChar)
    for (let i = 0; i < 8; i++) if (i !== 3) expect(bad[i]).toBe(chain[i])
    const { rationale: r0, ...rest0 } = chain[3]
    const { rationale: r1, ...rest1 } = bad[3]
    expect(rest1).toEqual(rest0)
    expect(r1).toHaveLength(r0.length)
    expect([...r1].filter((c, i) => c !== r0[i])).toHaveLength(1)
    expect(await verifyChain(bad)).toMatchObject({ ok: false, broken_seq: 3 })
  })
})
