import { Fragment, useEffect, useRef, useState } from 'react'
import { CELL_SHORT, tokenParts, type CellState, type MatrixColumn } from './model'
import './desk.css'

const LEGEND: CellState[] = ['BLOCKED', 'DUE', 'AVAILABLE', 'NOT_STARTED', 'CLEARED', 'SUPPRESSED', 'EXEMPT', 'N/A_REGIME']
const STATE_TEXT: Record<CellState, string> = {
  BLOCKED: 'Blocked',
  DUE: 'Due',
  AVAILABLE: 'Available',
  NOT_STARTED: 'Not started',
  CLEARED: 'Done',
  SUPPRESSED: 'Withheld',
  EXEMPT: 'Exempt',
  'N/A_REGIME': 'N/A',
}
const FLASH_MS = 700

export function Matrix(props: { caseId: string; columns: MatrixColumn[]; selectedId: string | null; onSelectCell: (id: string) => void }) {
  const cells = props.columns.flatMap((c) => c.cells)
  // flash a cell when its state changes within the same case (not on a case switch)
  const seen = useRef<{ caseId: string; states: Map<string, CellState>; until: Map<string, number> }>({ caseId: '', states: new Map(), until: new Map() })
  const mem = seen.current
  const now = Date.now()
  if (mem.caseId === props.caseId) {
    for (const c of cells) {
      const prev = mem.states.get(c.id)
      if (prev && prev !== c.state) mem.until.set(c.id, now + FLASH_MS)
    }
  } else mem.until.clear()
  useEffect(() => {
    mem.caseId = props.caseId
    mem.states = new Map(cells.map((c) => [c.id, c.state]))
  })
  // bottom cue only while the scroller has more below (desktop, where the matrix scrolls inside)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const el = scrollRef.current!
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 1)
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    ro.observe(el.firstElementChild!)
    return () => {
      el.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [])
  const counts = new Map<CellState, number>()
  for (const c of cells) counts.set(c.state, (counts.get(c.state) ?? 0) + 1)
  return (
    <div className="desk-matrix-wrap" data-more={more || undefined}>
      <ul className="desk-legend" aria-label="Cell states">
        {LEGEND.filter((s) => counts.has(s)).map((s) => (
          <li key={s} data-state={s}>
            <span className="desk-legend-sw" aria-hidden="true" />
            {STATE_TEXT[s]} <b>{counts.get(s)}</b>
          </li>
        ))}
      </ul>
      <div className="desk-matrix-scroll" ref={scrollRef}>
        <div className="desk-matrix" role="grid" aria-label="Rule matrix">
          {props.columns.map((col) => {
            const open = col.cells.filter((c) => c.state === 'DUE' || c.state === 'BLOCKED').length
            return (
              <div key={col.id} className="desk-col" role="rowgroup" data-testid={`col-${col.id}`}>
                <div className="desk-col-head" role="columnheader">
                  <span className="desk-col-title">{col.title}</span>
                  <span className="desk-col-meta">
                    <span className="desk-col-due">{col.due ?? '—'}</span>
                    <span className="desk-col-count" aria-label={`${open} of ${col.cells.length} open`}>
                      {open}/{col.cells.length}
                    </span>
                  </span>
                </div>
                {col.cells.map((c) => {
                  const flash = (mem.until.get(c.id) ?? 0) > now
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="gridcell"
                      className="desk-cell"
                      data-testid={`cell-${c.id}`}
                      data-state={c.state}
                      aria-pressed={props.selectedId === c.id}
                      title={c.label}
                      onClick={() => props.onSelectCell(c.id)}
                    >
                      {flash && <span key={mem.until.get(c.id)} className="desk-cell-flash" aria-hidden="true" />}
                      <span className="desk-cell-state">{STATE_TEXT[c.state]}</span>
                      <span className="desk-cell-label">
                        {tokenParts(CELL_SHORT[c.id] ?? c.label).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)}
                      </span>
                      <span className="desk-cell-sub">{c.sub}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
