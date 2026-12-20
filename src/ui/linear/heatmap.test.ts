import { describe, expect, it } from 'vitest'
import type { CaseId, CaseState, Regime } from '../../types'
import { CASES, CASE_ORDER } from '../../fixtures/cases'
import { mockAdapter } from '../../signal/mockAdapter'
import { initialState, reducer } from '../../state/reducer'
import { buildMatrix, type MatrixCell, type MatrixColumn } from '../../desk/model'
import { derive } from '../view'
import { heatCell, heatGrid, scoresAttr, shortCode, STAGES } from './heatmap'

const states = (regime: Regime = 'DUAL_REG_BD_CA') =>
  Object.fromEntries(CASE_ORDER.map((id) => [id, initialState(id, { regime })])) as Record<CaseId, CaseState>
const grid = (s: Record<CaseId, CaseState>, active: CaseId = 'C01', chainOk = true) => heatGrid(s, active, buildMatrix(derive(s[active]), chainOk))
const col = (...st: MatrixCell['state'][]): MatrixColumn => ({ id: 'trigger', title: '', due: null, cells: st.map((state, i) => ({ id: `c${i}`, state }) as MatrixCell) })

describe('rule heatmap', () => {
  it('scores the worst cell per column; ties go to the first; SUPPRESSED is handled', () => {
    expect(heatCell(col('CLEARED', 'DUE', 'BLOCKED', 'DUE', 'BLOCKED'))).toMatchObject({ score: 3, count: 2, cell: { id: 'c2' } })
    expect(heatCell(col('SUPPRESSED', 'EXEMPT'))).toMatchObject({ score: 1, count: 1, cell: { id: 'c0' } })
    expect(heatCell(col('EXEMPT', 'N/A_REGIME'))).toMatchObject({ score: 0, cell: { id: 'c0' } })
    expect(heatCell(col())).toEqual({ score: 0, count: 0, cell: null, ids: [] })
  })

  it('labels Hold/Due/Done/N/A with a count when several cells share the worst state', () => {
    expect(shortCode({ score: 2, count: 4, cell: null, ids: [] })).toBe('Due ×4')
    expect(shortCode({ score: 3, count: 1, cell: null, ids: [] })).toBe('Hold')
    expect(shortCode({ score: 0, count: 3, cell: null, ids: [] })).toBe('N/A')
  })

  it('covers all four cases over the six stages, C01 blocked at the release gate', () => {
    const g = grid(states())
    expect(g.map((r) => r.label)).toEqual(['C01 Halstead', 'C02 Morales', 'C03 Nair', 'C04 Chen'])
    expect(g.every((r) => r.cells.length === STAGES.length)).toBe(true)
    expect(g[0].cells[5].score).toBe(3)
  })

  it('moves with the regime, the signal, the clock and the ledger', async () => {
    const base = scoresAttr(grid(states()))
    expect(scoresAttr(grid(states('BROKER_DEALER_FINRA')))).not.toBe(base)
    expect(scoresAttr(grid(states('STANDALONE_RIA_CA')))).not.toBe(scoresAttr(grid(states('BROKER_DEALER_FINRA'))))

    const s = states()
    const response = await mockAdapter.request(CASES.C01.signal_request, 'OFFLINE')
    const off = { ...s, C01: reducer(s.C01, { type: 'SIGNAL_RECEIVED', response }) }
    expect(scoresAttr(grid(off))).not.toBe(base)

    const R = 'New payee and contact details changed this week; holding for review.'
    const held = [{ type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: R }].reduce((x, a) => reducer(x, a as never), s.C01)
    const expired = reducer(held, { type: 'SCRUB_TO', bd: 30 })
    expect(scoresAttr(grid({ ...s, C01: expired }))).not.toBe(scoresAttr(grid({ ...s, C01: held })))

    expect(scoresAttr(grid(s, 'C01', false))).not.toBe(base)
    // an inactive case reads its own tampered flag
    const tampered = { ...s, C02: { ...s.C02, tampered: true } }
    expect(scoresAttr(grid(tampered)).split('|')[1]).not.toBe(base.split('|')[1])
  })
})
