import { describe, expect, it } from 'vitest'
import type { AdapterMode, CaseId, CaseState } from '../../types'
import { CASES } from '../../fixtures/cases'
import { mockAdapter } from '../../signal/mockAdapter'
import { initialState, reducer } from '../../state/reducer'
import { buildConveyor, buildTelemetry } from '../../desk/model'
import { derive } from '../view'
import { caseRow, chips, verdict } from './overview'

async function withSignal(id: CaseId, mode: AdapterMode = CASES[id].default_adapter_mode): Promise<CaseState> {
  const response = await mockAdapter.request(CASES[id].signal_request, mode)
  return reducer(initialState(id), { type: 'SIGNAL_RECEIVED', response })
}
const chipMap = (s: CaseState, ok = true) => Object.fromEntries(chips(derive(s), buildTelemetry(derive(s), { ok, broken_seq: ok ? undefined : 3 })).map((c) => [c.id, c]))

describe('linear overview', () => {
  it('C01 on an anomaly signal reads as a hold on the $185,000 wire', async () => {
    expect(verdict(derive(await withSignal('C01')))).toBe('Hold $185,000 wire pending review.')
  })

  it('a tampered ledger outranks every other verdict', async () => {
    const s = reducer(await withSignal('C04', 'CLEAN'), { type: 'SET_TAMPERED', tampered: true })
    expect(verdict(derive(s))).toMatch(/^Hold .*audit ledger failed verification\.$/)
  })

  it('chips come in the spec order with the prior 5-bd reading and a mock signal latency', async () => {
    const s = await withSignal('C01')
    const v = derive(s)
    const list = chips(v, buildTelemetry(v, { ok: true }))
    expect(list.map((c) => c.id)).toEqual(['status', 'deadline', 'aggregate', 'signal', 'ledger', 'tc'])
    const m = chipMap(s)
    expect(m.status).toMatchObject({ label: 'Hold', wash: 'error' })
    expect(m.aggregate.label).toBe('Prior 5-bd: $0 · +$185K req')
    expect(m.signal.label).toMatch(/^MOCK \d+ms$/)
    expect(m.ledger).toMatchObject({ label: 'Ledger Valid', wash: 'success' })
    expect(m.tc.label).toMatch(/^Trusted Contact · Sister · /)
  })

  it('offline signal is a TIMEOUT error chip; a broken chain names its seq; pending before the signal lands', async () => {
    expect(chipMap(await withSignal('C04', 'OFFLINE')).signal).toMatchObject({ wash: 'error' })
    expect(chipMap(await withSignal('C04', 'OFFLINE')).signal.label).toMatch(/^(TIMEOUT|UNAVAILABLE)$/)
    expect(chipMap(initialState('C04'), false).ledger).toMatchObject({ label: 'Ledger BROKEN at 3', wash: 'error' })
    expect(chipMap(initialState('C04')).signal).toMatchObject({ label: 'Signal pending', wash: null })
  })

  it('case rows carry the gate bucket and a binding date only while a hold runs', async () => {
    const held = [{ type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: 'Reviewed against the case file.' }] as const
    const states = { C01: held.reduce(reducer, await withSignal('C01')), C02: initialState('C02'), C03: initialState('C03'), C04: initialState('C04') }
    const blocks = buildConveyor((Object.keys(states) as CaseId[]).map((id) => ({ f: CASES[id], s: states[id as keyof typeof states] })), 'C01')
    const rows = blocks.map((b) => caseRow(b, states[b.case_id as keyof typeof states]))
    expect(rows[0]).toMatchObject({ id: 'C01', client: 'Arthur Halstead', amount: '$185K', active: true })
    for (const r of rows) {
      const s = states[r.id as keyof typeof states]
      const running = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION'].includes(s.hold.stage)
      expect(r.due === null).toBe(!running)
      if (r.due) expect(r.due).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/)
    }
    expect(rows[0].due).not.toBeNull()
    expect(rows[3].bucket).toBe('REVIEW')
  })
})
