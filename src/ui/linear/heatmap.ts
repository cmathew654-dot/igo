import type { CaseId, CaseState } from '../../types'
import { CASES, CASE_ORDER } from '../../fixtures/cases'
import { buildMatrix, type CellState, type MatrixCell, type MatrixColumn } from '../../desk/model'
import { derive } from '../view'

/** The six buildMatrix columns, in their order, with the heatmap's axis labels. */
export const STAGES = ['Rules triggered', 'Notices (2 bd)', 'Initial hold (15 bd)', 'Extensions', 'Agency reports', 'Release checks']

export type Score = 0 | 1 | 2 | 3
// SUPPRESSED is a documented decision not to notify: handled, not blocking.
export const SCORE: Record<CellState, Score> = { EXEMPT: 0, 'N/A_REGIME': 0, NOT_STARTED: 0, AVAILABLE: 0, CLEARED: 1, SUPPRESSED: 1, DUE: 2, BLOCKED: 3 }
const CODE = ['N/A', 'Done', 'Due', 'Hold'] as const

/** One (case, stage) square: the worst cell in the column, how many cells share that score, and the cell a click opens. */
export interface HeatCell {
  score: Score
  count: number
  cell: MatrixCell | null // worst cell, first in column order on a tie; the first cell when the column scores 0
  ids: string[] // every cell in the stage, so a matrix selection highlights its square
}
export interface HeatRow {
  case_id: CaseId
  label: string // "C01 Halstead"
  cells: HeatCell[]
  blocked: number
  due: number
}

export function heatCell(col: MatrixColumn): HeatCell {
  let worst: MatrixCell | null = null
  let count = 0
  for (const c of col.cells) {
    const s = SCORE[c.state]
    if (!worst || s > SCORE[worst.state]) {
      worst = c
      count = 1
    } else if (s === SCORE[worst.state]) count++
  }
  return { score: worst ? SCORE[worst.state] : 0, count, cell: worst, ids: col.cells.map((c) => c.id) }
}

export function heatRow(case_id: CaseId, columns: MatrixColumn[]): HeatRow {
  const all = columns.flatMap((c) => c.cells)
  return {
    case_id,
    label: `${case_id} ${CASES[case_id].client.display_name.split(' ').pop()}`,
    cells: columns.map(heatCell),
    blocked: all.filter((c) => c.state === 'BLOCKED').length,
    due: all.filter((c) => c.state === 'DUE').length,
  }
}

/** Every case, live: the active one from App's columns (ledger-verified chain), the rest from their own state. */
export function heatGrid(states: Record<CaseId, CaseState>, active: CaseId, activeColumns: MatrixColumn[]): HeatRow[] {
  return CASE_ORDER.map((id) => heatRow(id, id === active ? activeColumns : buildMatrix(derive(states[id]), !states[id].tampered)))
}

/** "DUE", or "DUE ×4" when four cells share the worst score. */
export const shortCode = (h: HeatCell) => (h.count > 1 && h.score > 0 ? `${CODE[h.score]} ×${h.count}` : CODE[h.score])

/** Test hook: `C01:1.4 2.4 …|C02:…`, score.count per stage. */
export const scoresAttr = (rows: HeatRow[]) => rows.map((r) => `${r.case_id}:${r.cells.map((h) => `${h.score}.${h.count}`).join(' ')}`).join('|')

export const ariaSummary = (rows: HeatRow[]) =>
  `Rule heatmap by lifecycle stage. ${rows.map((r) => `${r.case_id}: ${r.blocked} blocked, ${r.due} due`).join('; ')}.`
