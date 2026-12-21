import { useState } from 'react'
import type { CaseState, RationaleSource, ReviewerAction } from '../types'
import { checkSteps, KEY_ACTIONS, MIN_REASON, type CellAction } from './model'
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
          rows={4}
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
