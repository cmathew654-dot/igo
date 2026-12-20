import { describe, expect, it } from 'vitest'
import type { AdapterMode, CaseId, CaseState } from '../../types'
import { CASES } from '../../fixtures/cases'
import { mockAdapter } from '../../signal/mockAdapter'
import { initialState, reducer } from '../../state/reducer'
import { buildConveyor, buildMatrix, buildTelemetry } from '../../desk/model'
import { derive } from '../view'
import { approveBar, caseRow, checklist, chips, clockCells, deadlinePlan, summary, verdict } from './overview'

async function withSignal(id: CaseId, mode: AdapterMode = CASES[id].default_adapter_mode): Promise<CaseState> {
  const response = await mockAdapter.request(CASES[id].signal_request, mode)
  return reducer(initialState(id), { type: 'SIGNAL_RECEIVED', response })
}
const chipMap = (s: CaseState, ok = true) => Object.fromEntries(chips(derive(s), buildTelemetry(derive(s), { ok, broken_seq: ok ? undefined : 3 })).map((c) => [c.id, c]))

describe('linear overview', () => {
  it('C01 reads as a plain hold verdict with a fact-based summary', async () => {
    const v = derive(await withSignal('C01'))
    expect(verdict(v)).toBe('Hold $185,000 wire pending review.')
    expect(summary(v)).toContain('Arthur Halstead (78, CA)')
    expect(summary(v)).toContain('18.5×')
  })

  it('a tampered audit log outranks every other verdict', async () => {
    const s = reducer(await withSignal('C04', 'CLEAN'), { type: 'SET_TAMPERED', tampered: true })
    expect(verdict(derive(s))).toMatch(/^Hold .*audit log failed integrity check\.$/)
  })

  it('chips hide routine backend noise and only show human-relevant facts', async () => {
    const s = await withSignal('C01')
    const m = chipMap(s)
    expect(m.status).toMatchObject({ label: 'Hold recommended', wash: 'error' })
    expect(m.deadline.label).toBe('Hold clock not started yet')
    expect(m.tc.label).toBe('Sister Margaret on file · notify within 2 bd of hold')
    expect(m.signal).toBeUndefined()
    expect(m.ledger).toBeUndefined()
    expect(m.aggregate).toBeUndefined()

    const split = reducer(s, { type: 'TOGGLE_STRUCTURING', on: true })
    expect(chipMap(split).aggregate.label).toBe('3 prior transfers · 3 accounts: $139.7K')
  })

  it('offline signal and tampered audit log surface as error chips when actually broken', async () => {
    expect(chipMap(await withSignal('C04', 'OFFLINE')).signal).toMatchObject({
      label: 'Identity check offline — manual review',
      wash: 'error',
    })
    expect(chipMap(initialState('C04'), false).ledger).toMatchObject({
      label: 'Audit log tampered at entry 3',
      wash: 'error',
    })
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
    expect(rows[1].bucket).toBe('HOLD')
    expect(rows[2].bucket).toBe('HOLD')
    expect(rows[3].bucket).toBe('REVIEW')
  })
})

describe('linear overview body', () => {
  const R = 'Reviewed against the case file and the callback log.'
  const cols = (s: CaseState, chainOk = true) => buildMatrix(derive(s), chainOk)

  it('checklist is the Release checks column minus the release cell', async () => {
    const s = await withSignal('C04', 'CLEAN')
    const rows = checklist(cols(s))
    expect(rows.map((r) => r.cell.id)).toEqual(['gate-escrow_callback', 'signal', 'chain'])
    expect(rows.map((r) => [r.label, r.cell.state, r.wash])).toEqual([
      ['Escrow callback', 'BLOCKED', 'error'],
      ['Identity check', 'CLEARED', 'success'],
      ['Audit log', 'CLEARED', 'success'],
    ])
    expect(checklist(cols(s, false))[2].cell.state).toBe('BLOCKED')
  })

  it('approve bar uses plain step counts and full release date', async () => {
    const c01 = approveBar(cols(await withSignal('C01')), derive(await withSignal('C01')))
    expect(c01).toMatchObject({ status: 'blocked', text: '4 steps remaining', label: 'Approve Wire' })
    expect(c01.action?.label).toBe('Approve')
    const clean = await withSignal('C04', 'CLEAN')
    expect(approveBar(cols(clean), derive(clean)).text).toBe('1 step remaining')
    const off = await withSignal('C04', 'OFFLINE')
    expect(approveBar(cols(off), derive(off)).text).toBe('2 steps remaining')
    const steps = [
      { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R },
      { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' },
    ] as const
    const ready = steps.reduce(reducer, clean)
    expect(approveBar(cols(ready), derive(ready))).toMatchObject({ status: 'ready', text: 'Ready to approve' })
    const done = reducer(ready, { type: 'APPROVE_RELEASE', rationale: R })
    expect(approveBar(cols(done), derive(done))).toMatchObject({ status: 'released', text: 'Approved · Fri Dec 18, 2026', action: null })
  })

  it('deadline plan respects earliest-clock-binds (CA 25 bd cap under Dual, 55 bd only under FINRA-only)', async () => {
    const s = await withSignal('C01')
    const before = deadlinePlan(derive(s), cols(s))
    expect(before.applicable).toBe(true)
    expect(before.placed).toBe(false)
    expect(before.placeRow?.cell.id).toBe('finra2165_hold_expiry')
    expect(before.milestones.map((m) => m.date)).toEqual(['Thu Dec 17', 'Mon Dec 21', 'Mon Jan 11', 'Tue Jan 26'])

    const bdOnly = reducer(s, { type: 'SET_REGIME', regime: 'BROKER_DEALER_FINRA' })
    expect(deadlinePlan(derive(bdOnly), cols(bdOnly)).milestones.map((m) => m.date)).toEqual(['Thu Dec 17', 'Mon Dec 21', 'Mon Jan 11', 'Wed Mar 10'])

    const held = ([{ type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: R }] as const).reduce(reducer, s)
    const after = deadlinePlan(derive(held), cols(held))
    expect(after.placed).toBe(true)
    expect(after.bindingDate).toBe('Mon Jan 11, 2027')
    // Under Dual regime CA caps initial hold at 15 bd, so +10 bd FINRA extension is disabled.
    expect(after.nextRows.map((r) => r.cell.id)).not.toContain('ext-internal')
    expect(after.nextRows.map((r) => r.cell.id)).toContain('ext-ca')
    expect(approveBar(cols(held), derive(held)).needsCco).toBe(true)

    const finra = reducer(held, { type: 'SET_REGIME', regime: 'BROKER_DEALER_FINRA' })
    expect(deadlinePlan(derive(finra), cols(finra)).nextRows.map((r) => r.cell.id)).toContain('ext-internal')

    const ria = reducer(held, { type: 'SET_REGIME', regime: 'STANDALONE_RIA_CA' })
    const riaPlan = deadlinePlan(derive(ria), cols(ria))
    expect(riaPlan.nextRows.map((r) => r.cell.id)).not.toContain('ext-internal')
    expect(riaPlan.nextRows.map((r) => r.cell.id)).toContain('ext-ca')
  })

  it('clock cells are Hold and Ext columns; RIA · CA quiets the FINRA extensions', async () => {
    const s = await withSignal('C01')
    expect(clockCells(cols(s)).map((r) => r.cell.id)).toEqual(['finra2165_hold_expiry', 'ca15630_2_delay_expiry', 'ext-internal', 'ext-agency', 'ext-ca'])
    const ria = reducer(s, { type: 'SET_REGIME', regime: 'STANDALONE_RIA_CA' })
    const m = Object.fromEntries(clockCells(cols(ria)).map((r) => [r.cell.id, r]))
    expect(m['ext-internal']).toMatchObject({ quiet: true, cell: { state: 'N/A_REGIME' } })
    expect(m['ext-ca'].quiet).toBe(false)
  })
})
