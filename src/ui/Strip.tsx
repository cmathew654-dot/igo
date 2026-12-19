import { BRAND } from '../brand'
import { CASES, CASE_ORDER } from '../fixtures/cases'
import { TRUTH_LABELS } from '../export/packet'
import type { CaseId } from '../types'
import { Segmented } from './controls'
import { POSTURE_LABEL, REGIMES, ROLES, bdLeft } from './labels'
import type { Dispatch, View } from './view'
import { Wordmark } from './Wordmark'

export function Strip({ v, dispatch, brandOpen, onBrandHover, onExam }: {
  v: View
  dispatch: Dispatch
  brandOpen: 'payoff' | 'hover' | null
  onBrandHover: (on: boolean) => void
  onExam: () => void
}) {
  const { s, f, gate, deadline } = v
  const total = f.gates.length
  const counter = s.released
    ? `Released by ${ROLES.find((r) => r.value === s.released!.by)!.label} · Day ${s.released.sim_bd}`
    : v.openGates === 0
      ? `All ${total} requirements cleared`
      : `${v.openGates} of ${total} requirements open`
  const reason = s.released
    ? `${f.release_label} completed and sealed to the ledger.`
    : gate.allowed
      ? 'Release unlocked. A registered principal or the CCO signs.'
      : `Next: ${gate.blockers[0].message}`

  return (
    <header className="strip">
      <div className="strip-top">
        <h1 className="brand">
          <span
            className="brand-mark"
            tabIndex={0}
            onMouseEnter={() => onBrandHover(true)}
            onMouseLeave={() => onBrandHover(false)}
            onFocus={() => onBrandHover(true)}
            onBlur={() => onBrandHover(false)}
          >
            <Wordmark open={brandOpen !== null} anchor="start" tempo={brandOpen === 'payoff' ? 'payoff' : 'hover'} />
          </span>
          <span className="brand-tag">{BRAND.tagline}</span>
        </h1>
        <p className="truth" data-testid="truth-chip">
          <span className="truth-chip">{TRUTH_LABELS.join(' · ')}</span>
          <span className="truth-pii">Synthetic demo only — do not enter real client PII.</span>
        </p>
      </div>

      <div className="strip-controls">
        <Segmented<CaseId>
          name="case"
          legend="Case"
          className="seg-cases"
          value={s.case_id}
          options={CASE_ORDER.map((id) => ({
            value: id,
            title: CASES[id].title,
            label: (
              <>
                <span className="case-n">{CASES[id].index}</span>
                <span className="case-name">{CASES[id].client.display_name}</span>
              </>
            ),
          }))}
          onChange={(id) => dispatch({ type: 'LOAD_CASE', case_id: id })}
          testid={(id) => `case-${id}`}
        />
        <Segmented
          name="regime"
          legend="Firm regime"
          value={s.regime}
          options={REGIMES.map((r) => ({ value: r.value, label: r.label, title: r.long }))}
          onChange={(regime) => dispatch({ type: 'SET_REGIME', regime })}
          testid={(r) => `regime-${r}`}
        />
        <Segmented
          name="role"
          legend="Reviewer"
          value={s.role}
          options={ROLES.map((r) => ({ value: r.value, label: r.label, title: r.long }))}
          onChange={(role) => dispatch({ type: 'SET_ROLE', role })}
          testid={(r) => `role-${r}`}
        />
        <button type="button" className="btn btn-quiet strip-exam" onClick={onExam} data-testid="btn-exam-packet">
          Exam packet <kbd>E</kbd>
        </button>
      </div>

      <div className="slab" data-posture={v.posture} data-testid="posture" role="status" aria-live="polite" aria-atomic="true">
        <div className="slab-state">
          <span className="slab-word">
            {v.posture === 'HOLD' && (s.hold.stage === 'NONE' || s.hold.stage === 'RELEASED') ? 'Release blocked' : POSTURE_LABEL[v.posture]}
          </span>
          <span className="slab-counter" data-testid="gate-counter">
            <span key={counter} className="tick">{counter}</span>
          </span>
        </div>
        <p className="slab-reason">{reason}</p>
        <div className="deadline" data-testid="next-deadline">
          <span className="deadline-k">Next binding deadline</span>
          {deadline && deadline.due_bd !== null && deadline.due_date !== null ? (
            <>
              <span className="deadline-v">{deadline.label}</span>
              <span className="deadline-d">
                {v.dateOfBd(deadline.due_bd)} · Day {deadline.due_bd} · {bdLeft(deadline.due_bd, s.scrub_bd)}
              </span>
            </>
          ) : (
            <span className="deadline-v">No statutory clock running</span>
          )}
        </div>
      </div>
    </header>
  )
}
