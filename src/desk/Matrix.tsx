import { Fragment } from 'react'
import { tokenParts, type MatrixColumn } from './model'
import './desk.css'

export function Matrix(props: { columns: MatrixColumn[]; selectedId: string | null; onSelectCell: (id: string) => void }) {
  return (
    <div className="desk-matrix-scroll">
      <div className="desk-matrix" role="grid" aria-label="Rule matrix">
        {props.columns.map((col) => {
          const open = col.cells.filter((c) => c.state === 'DUE' || c.state === 'BLOCKED').length
          return (
            <div key={col.id} className="desk-col" role="rowgroup" data-testid={`col-${col.id}`}>
              <div className="desk-col-head" role="columnheader">
                <span className="desk-col-title">{col.title}</span>
                <span className="desk-col-count" aria-label={`${open} of ${col.cells.length} open`}>
                  {open}/{col.cells.length}
                </span>
              </div>
              {col.cells.map((c) => (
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
                  <span className="desk-cell-state">{c.state}</span>
                  <span className="desk-cell-label">
                    {tokenParts(c.label).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)}
                  </span>
                  <span className="desk-cell-sub">{c.sub}</span>
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
