import { describe, it, expect } from 'vitest'
import type { LedgerDraft } from '../types'
import { GENESIS, canonicalJson, sealDrafts, tamperOneChar, verifyChain } from './chain'

const drafts: LedgerDraft[] = [0, 1, 2, 3, 4].map((seq) => ({
  seq,
  at_utc: '2026-12-17T18:00:00.000Z',
  sim_bd: seq,
  case_id: 'C01',
  actor_role: 'OPS_ANALYST',
  action: ['CASE_OPENED', 'PLACE_HOLD', 'CLEAR_GATE', 'NOTIFY_TRUSTED_CONTACT', 'APPROVE_RELEASE'][seq],
  outcome: 'APPLIED',
  detail: { note: `entry ${seq}`, ok: true, n: null },
}))

describe('ledger chain', () => {
  it('sorts keys canonically', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}')
  })

  it('a 5-entry chain verifies', async () => {
    const chain = await sealDrafts(drafts, [])
    expect(chain).toHaveLength(5)
    expect(chain[0].prev_hash).toBe(GENESIS)
    expect(chain[3].prev_hash).toBe(chain[2].entry_hash)
    const v = verifyChain(await chain)
    expect(await v).toEqual({ ok: true, head_hash: chain[4].entry_hash, length: 5 })
  })

  it('appends to an existing chain', async () => {
    const first = await sealDrafts(drafts.slice(0, 2), [])
    const all = await sealDrafts(drafts, first)
    expect(all).toEqual(await sealDrafts(drafts, []))
  })

  it('one changed character at seq 2 breaks the chain at seq 2', async () => {
    const chain = await sealDrafts(drafts, [])
    const bad = tamperOneChar(chain, 2)
    expect(bad[2].action).not.toBe(chain[2].action)
    expect(bad[2].action).toHaveLength(chain[2].action.length)
    expect(chain[2].action).toBe('CLEAR_GATE')
    expect(await verifyChain(bad)).toMatchObject({ ok: false, broken_seq: 2 })
  })
})
