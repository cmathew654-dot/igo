import { describe, expect, it } from 'vitest'
import type { AdapterMode, CaseId, CaseState } from '../../types'
import { CASES } from '../../fixtures/cases'
import { mockAdapter } from '../../signal/mockAdapter'
import { initialState, reducer } from '../../state/reducer'
import { buildConveyor, buildMatrix, buildTelemetry } from '../../desk/model'
import { derive } from '../view'
import { approveBar, caseRow, checklist, chips, clockCells, clockTicks, verdict } from './overview'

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

describe('linear overview body', () => {
  const R = 'Reviewed against the case file and the callback log.'
  const cols = (s: CaseState, chainOk = true) => buildMatrix(derive(s), chainOk)

  it('checklist is the Release Gate column minus the release cell, checked only when CLEARED', async () => {
    const s = await withSignal('C04', 'CLEAN')
    const rows = checklist(cols(s))
    expect(rows.map((r) => r.cell.id)).toEqual(['gate-escrow_callback', 'signal', 'chain'])
    expect(rows.map((r) => [r.label, r.cell.state, r.wash])).toEqual([
      ['Escrow callback', 'BLOCKED', 'error'],
      ['Identity signal', 'CLEARED', 'success'],
      ['Ledger chain', 'CLEARED', 'success'],
    ])
    expect(checklist(cols(s, false))[2].cell.state).toBe('BLOCKED')
  })

  it('approve bar carries the exact blocker count, counts an offline signal, and turns released', async () => {
    const c01 = approveBar(cols(await withSignal('C01')), derive(await withSignal('C01')))
    expect(c01).toMatchObject({ status: 'blocked', text: '4 blockers', label: 'Approve Wire' })
    expect(c01.action?.label).toBe('Approve')
    const clean = await withSignal('C04', 'CLEAN')
    expect(approveBar(cols(clean), derive(clean)).text).toBe('1 blocker')
    const off = await withSignal('C04', 'OFFLINE')
    expect(approveBar(cols(off), derive(off)).text).toBe('2 blockers')
    const steps = [
      { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R },
      { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' },
    ] as const
    const ready = steps.reduce(reducer, clean)
    expect(approveBar(cols(ready), derive(ready))).toMatchObject({ status: 'ready', text: 'Ready to approve' })
    const done = reducer(ready, { type: 'APPROVE_RELEASE', rationale: R })
    expect(approveBar(cols(done), derive(done))).toMatchObject({ status: 'released', text: 'Released bd 0', action: null })
  })

  it('clock ticks sit at Day 0, 2, 15, 25, 55 from the hold and drop past the scrubber end', () => {
    expect(clockTicks(null).map((t) => t.bd)).toEqual([0, 2, 15, 25, 55])
    expect(clockTicks(null)[4].x).toBeCloseTo(55 / 58)
    expect(clockTicks(10).map((t) => t.bd)).toEqual([10, 12, 25, 35])
  })

  it('clock cells are the Hold and Ext columns; RIA · CA quiets the FINRA extensions', async () => {
    const s = await withSignal('C01')
    expect(clockCells(cols(s)).map((r) => r.cell.id)).toEqual(['finra2165_hold_expiry', 'ca15630_2_delay_expiry', 'ext-internal', 'ext-agency', 'ext-ca'])
    const ria = reducer(s, { type: 'SET_REGIME', regime: 'STANDALONE_RIA_CA' })
    const m = Object.fromEntries(clockCells(cols(ria)).map((r) => [r.cell.id, r]))
    expect(m['ext-internal']).toMatchObject({ quiet: true, cell: { state: 'N/A_REGIME' } })
    expect(m['ext-ca'].quiet).toBe(false)
  })
})
