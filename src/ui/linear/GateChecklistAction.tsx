import { useState } from 'react'
import type { CaseState, ReviewerAction } from '../../types'
import type { GateChecklistSpec } from '../../fixtures/gateChecklists'
import { checkSteps, KEY_ACTIONS, MIN_REASON, type CellAction } from '../../desk/model'

/** Side-by-side FINRA compliance verification checklist + spacious reviewer note box. */
export function GateChecklistAction({
  actions,
  spec,
  state,
  onAction,
}: {
  actions: CellAction[]
  spec: GateChecklistSpec
  state: CaseState
  onAction: (steps: ReviewerAction[]) => void
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [note, setNote] = useState('')
  const [summary, setSummary] = useState('')
  const doneCount = spec.items.filter((i) => checked[i.id]).length
  const total = spec.items.length
  const allChecked = doneCount === total
  const anyKey = actions.some((a) => KEY_ACTIONS.has(a.steps[a.steps.length - 1].type))

  const toggleItem = (id: string) => setChecked((prev) => ({ ...prev, [id]: !prev[id] }))

  const insertSummary = () => {
    const picked = spec.items.filter((i) => checked[i.id]).map((i) => i.rule)
    const rules = [...new Set(picked)].join(', ')
    const text = allChecked
      ? `Verified all ${total}/${total} checks (${rules}).`
      : `Verified ${doneCount}/${total} checks (${rules || 'in progress'}).`
    setSummary(text)
    setNote((prev) => {
      if (summary && prev.includes(summary)) return prev.replace(summary, text)
      return prev.trim() ? `${prev.trim()} ${text}` : text
    })
  }

  const trimmed = note.trim()
  const typed = summary ? note.replace(summary, '').trim() : trimmed
  const builtRationale = () => {
    const verified = spec.items.filter((i) => checked[i.id]).map((i) => i.label)
    const checklistTag = `Checklist ${doneCount}/${total}: ${verified.join('; ')}.`
    return trimmed ? `${trimmed} | ${checklistTag}` : checklistTag
  }

  const primarySlug = actions[0]?.label.replace(/\W+/g, '-') ?? 'gate'
  const firstDeny = actions
    .map((a) => checkSteps(state, a.steps.map((s) => ({ ...s, rationale: typed.length >= MIN_REASON ? typed : s.rationale }))))
    .find((r) => !r.ok)

  return (
    <div className="lin-gchk" data-testid={`checklist-${primarySlug}`}>
      <div className="lin-gchk-grid">
        <div className="lin-gchk-col">
          <div className="lin-gchk-head">
            <span className="lin-gchk-title">{spec.heading}</span>
            <span className="lin-gchk-count lin-num" data-done={allChecked || undefined}>
              {doneCount} of {total} verified
            </span>
          </div>
          <ul className="lin-gchk-list">
            {spec.items.map((item) => {
              const on = !!checked[item.id]
              return (
                <li key={item.id}>
                  <label className="lin-gchk-item" data-checked={on || undefined}>
                    <input
                      type="checkbox"
                      checked={on}
                      data-testid={`gchk-${item.id}`}
                      onChange={() => toggleItem(item.id)}
                    />
                    <span className="lin-gchk-box" aria-hidden="true">
                      <svg viewBox="0 0 14 14" width="12" height="12">
                        <path d="M3 7.2 5.7 9.8l5.3-5.6" />
                      </svg>
                    </span>
                    <span className="lin-gchk-text">
                      <span>{item.label}</span>
                      <span className="lin-gchk-rule">{item.rule}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="lin-gchk-note-col">
          <label className="desk-reason lin-gchk-note">
            <span className="desk-reason-k">
              Reviewer note ({anyKey ? 'min 20 typed chars to suppress · logged' : 'optional · logged to audit trail'})
            </span>
            <textarea
              value={note}
              rows={4}
              placeholder={spec.notePlaceholder}
              data-testid={`reason-${actions[0]?.label ?? primarySlug}`}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="lin-gchk-tools">
            <button
              type="button"
              className="btn btn-quiet lin-gchk-insert"
              disabled={doneCount === 0}
              onClick={insertSummary}
            >
              Insert check summary
            </button>
          </div>
        </div>
      </div>

      <div className="desk-action-row lin-gchk-foot">
        {actions.map((a, idx) => {
          const main = a.steps[a.steps.length - 1]
          const isKey = KEY_ACTIONS.has(main.type)
          const check = checkSteps(
            state,
            a.steps.map((s) => ({ ...s, rationale: typed.length >= MIN_REASON ? typed : s.rationale })),
          )
          const noteOk = !isKey || typed.length >= MIN_REASON
          const canSubmit = check.ok && allChecked && noteOk
          const rationaleSource = !typed ? 'SUGGESTED' : summary ? 'EDITED' : 'TYPED'
          return (
            <button
              key={a.label}
              type="button"
              className={`btn ${idx === 0 ? 'btn-primary' : 'btn-quiet'} lin-approve-btn`}
              disabled={!canSubmit}
              aria-describedby={firstDeny ? `desk-why-${primarySlug}` : undefined}
              data-testid={`action-${a.label}`}
              onClick={() =>
                onAction(
                  a.steps.map((s) => ({
                    ...s,
                    rationale: builtRationale(),
                    rationale_source: rationaleSource,
                  })),
                )
              }
            >
              {a.label}
            </button>
          )
        })}
        {!allChecked && !firstDeny && (
          <span className="lin-h-meta">Complete all {total} compliance checks to proceed</span>
        )}
        {allChecked && anyKey && typed.length < MIN_REASON && (
          <span className="lin-h-meta">Type at least {MIN_REASON} chars (summary excluded) to suppress notice</span>
        )}
        {firstDeny && (
          <span id={`desk-why-${primarySlug}`} className="desk-deny">
            {firstDeny.message}
          </span>
        )}
      </div>
    </div>
  )
}
