import { useState, type CSSProperties } from 'react'
import type { CaseState, RationaleSource, ReviewerAction } from '../types'
import { checkSteps, KEY_ACTIONS, MIN_REASON, RULE_SHORT, type CellAction, type CellState, type MatrixCell } from './model'

const STATE_LABEL: Record<CellState, string> = {
  BLOCKED: 'Blocked',
  DUE: 'Due',
  AVAILABLE: 'Available',
  NOT_STARTED: 'Not started',
  CLEARED: 'Done',
  SUPPRESSED: 'Withheld',
  EXEMPT: 'Exempt',
  'N/A_REGIME': 'N/A',
}
const META_RULE_LABEL: Record<string, string> = {
  GATE: 'Release check',
  SIGNAL: 'Identity check',
  CHAIN: 'Audit log',
  RELEASE: 'Approval',
}
import './desk.css'

/** One cell action: reason field, the rule's dry-run, Use suggestion. `label` only renames the button; testids keep the action's own label. */
export function ActionRow({ a, state, onAction, label, className }: { a: CellAction; state: CaseState; onAction: (steps: ReviewerAction[]) => void; label?: string; className?: string }) {
  const main = a.steps[a.steps.length - 1]
  const suggestion = main.rationale
  const key = KEY_ACTIONS.has(main.type)
  const [text, setText] = useState(key ? '' : suggestion)
  const [fromSuggestion, setFromSuggestion] = useState(!key)
  const why = text.trim()
  const source: RationaleSource = !fromSuggestion ? 'TYPED' : why === suggestion.trim() ? 'SUGGESTED' : 'EDITED'
  // dry-run with the suggestion while the field is short, so the button shows the rule's own refusal, not "too short"
  const check = checkSteps(state, a.steps.map((s) => ({ ...s, rationale: why.length >= MIN_REASON ? why : s.rationale })))
  const short = why.length < (key ? MIN_REASON : 1)
  const slug = a.label.replace(/\W+/g, '-')
  return (
    <div className={`desk-action ${className ?? ''}`} data-key={key}>
      <label className="desk-reason">
        <span className="desk-reason-k">{key ? 'Your reason (required)' : 'Reason'}</span>
        <textarea
          value={text}
          rows={2}
          placeholder={key ? suggestion : undefined}
          onChange={(e) => setText(e.target.value)}
          data-testid={`reason-${a.label}`}
        />
      </label>
      <div className="desk-action-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!check.ok || short}
          aria-describedby={check.ok ? undefined : `desk-why-${slug}`}
          data-testid={`action-${a.label}`}
          onClick={() => {
            onAction(a.steps.map((s) => ({ ...s, rationale: why, rationale_source: source })))
            if (key) {
              setText('')
              setFromSuggestion(false)
            }
          }}
        >
          {label ?? a.label}
        </button>
        {key && (
          <>
            <button
              type="button"
              className="btn btn-quiet"
              data-testid={`use-suggestion-${a.label}`}
              onClick={() => {
                setText(suggestion)
                setFromSuggestion(true)
              }}
            >
              Use suggestion
            </button>
            <span className="desk-count" data-ok={!short} aria-live="polite">
              {Math.min(why.length, 999)}/{MIN_REASON}
            </span>
          </>
        )}
        {!check.ok && (
          <span id={`desk-why-${slug}`} className="desk-deny">
            {check.message}
          </span>
        )}
      </div>
    </div>
  )
}

export function DetailBar(props: { col: number; cell: MatrixCell; state: CaseState; onAction: (steps: ReviewerAction[]) => void; onClose: () => void }) {
  const c = props.cell
  return (
    <section
      className="desk-detail"
      data-testid="detail-bar"
      data-state={c.state}
      aria-label={`Detail: ${c.label}`}
      style={{ '--col': props.col } as CSSProperties}
    >
      <header className="desk-detail-head">
        <span className="desk-cell-state">{STATE_LABEL[c.state]}</span>
        <h3>{c.label}</h3>
        <button type="button" className="btn btn-quiet btn-icon" onClick={props.onClose} aria-label="Close detail">
          Close
        </button>
      </header>
      <dl className="desk-detail-grid">
        <dt>Rule</dt>
        <dd>{META_RULE_LABEL[c.rule_id] ?? RULE_SHORT[c.rule_id as keyof typeof RULE_SHORT] ?? c.rule_id}</dd>
        <dt>Why it applies</dt>
        <dd>{c.why}</dd>
        <dt>Citation</dt>
        <dd>{c.citation}</dd>
        <dt>What to do</dt>
        <dd>{c.required}</dd>
        <dt>Details</dt>
        <dd>
          <details className="lin-raw">
            <summary>Technical record (JSON)</summary>
            <pre className="desk-json" tabIndex={0}>{JSON.stringify(c.slice, null, 2)}</pre>
          </details>
        </dd>
      </dl>
      {c.actions.length > 0 && (
        <div className="desk-actions">
          {c.actions.map((a) => (
            <ActionRow key={`${props.state.case_id}-${c.id}-${a.label}`} a={a} state={props.state} onAction={props.onAction} />
          ))}
        </div>
      )}
    </section>
  )
}
