import type { Action, CaseState } from '../types'
import { CASES } from '../fixtures/cases'
import { applicableRules, classifyCase, computeObligations, nextBindingDeadline, regimeRails, ruleDeterminations } from '../rules/engine'
import { addBusinessDays, effectiveDay0 } from '../rules/calendar'
import { STATUTES } from '../rules/statutes'
import { posture, releaseGate } from '../state/selectors'
import { formatDateInt } from '../format'
import type { DraftContext } from '../drafts/templates'

/** Every engine read the screen needs, computed once per render. */
export function derive(s: CaseState) {
  const f = CASES[s.case_id]
  const cls = classifyCase(f, s.regime)
  const obligations = computeObligations(f, s)
  const day0 = effectiveDay0(f.event.requested_at_utc)
  const draftCtx: DraftContext = {
    fixture: f,
    state: s,
    caseClass: cls,
    rules: applicableRules(f, s.regime).map((id) => STATUTES[id]),
    obligations,
  }
  return {
    s,
    f,
    cls,
    rails: regimeRails(s.regime),
    determinations: ruleDeterminations(f, s.regime),
    obligations,
    deadline: nextBindingDeadline(obligations),
    gate: releaseGate(f, s),
    posture: posture(f, s),
    day0,
    dateOfBd: (bd: number) => formatDateInt(addBusinessDays(day0.day0, bd)),
    draftCtx,
    openGates: f.gates.filter((g) => !s.gates_cleared[g.id]).length,
  }
}

export type View = ReturnType<typeof derive>
export type Dispatch = (a: Action) => void
