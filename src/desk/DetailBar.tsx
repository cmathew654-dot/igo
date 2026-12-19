import { useState } from 'react'
import type { CaseState, ReviewerAction } from '../types'
import { checkSteps, type CellAction, type MatrixCell } from './model'
import './desk.css'

const MIN_RATIONALE = 20

function ActionRow({ a, state, onAction }: { a: CellAction; state: CaseState; onAction: (steps: ReviewerAction[]) => void }) {
  const [text, setText] = useState('')
  const steps = a.typedRationale ? a.steps.map((s) => ({ ...s, rationale: text })) : a.steps
  const check = checkSteps(state, steps)
  const id = `desk-why-${a.label.replace(/\W+/g, '-')}`
  return (
    <div className="desk-action">
      {a.typedRationale && (
        <label className="desk-typed">
          <span>Reason for suppressing the notice</span>
          <textarea value={text} rows={2} onChange={(e) => setText(e.target.value)} data-testid="suppress-rationale" />
          <span className="desk-count" data-ok={text.trim().length >= MIN_RATIONALE}>
            {text.trim().length}/{MIN_RATIONALE} characters
          </span>
        </label>
      )}
      <div className="desk-action-row">
        <button
          type="button"
          className="btn"
          disabled={!check.ok}
          aria-describedby={check.ok ? undefined : id}
          data-testid={`action-${a.label}`}
          onClick={() => {
            onAction(steps)
            setText('')
          }}
        >
          {a.label}
        </button>
        {!check.ok && (
          <span id={id} className="desk-deny">
            {!check.message.startsWith(check.reason) && <span className="desk-mono">{check.reason} </span>}
            {check.message}
          </span>
        )}
      </div>
    </div>
  )
}

export function DetailBar(props: { cell: MatrixCell; state: CaseState; onAction: (steps: ReviewerAction[]) => void; onClose: () => void }) {
  const c = props.cell
  return (
    <section className="desk-detail" data-testid="detail-bar" data-state={c.state} aria-label={`Detail: ${c.label}`}>
      <header className="desk-detail-head">
        <span className="desk-cell-state">{c.state}</span>
        <h3>{c.label}</h3>
        <button type="button" className="btn btn-quiet btn-icon" onClick={props.onClose} aria-label="Close detail">
          Close
        </button>
      </header>
      <dl className="desk-detail-grid">
        <dt>Rule ID</dt>
        <dd className="desk-mono">{c.rule_id}</dd>
        <dt>Why fired</dt>
        <dd>{c.why}</dd>
        <dt>Citation</dt>
        <dd>{c.citation}</dd>
        <dt>Required action</dt>
        <dd>{c.required}</dd>
        <dt>Signal slice</dt>
        <dd>
          <pre className="desk-json" tabIndex={0}>{JSON.stringify(c.slice, null, 2)}</pre>
        </dd>
      </dl>
      {c.actions.length > 0 && (
        <div className="desk-actions">
          {c.actions.map((a) => (
            <ActionRow key={`${c.id}-${a.label}`} a={a} state={props.state} onAction={props.onAction} />
          ))}
        </div>
      )}
    </section>
  )
}
