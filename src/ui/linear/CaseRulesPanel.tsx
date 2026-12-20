import type { ReviewerAction, RuleId } from '../../types'
import { STATUTES } from '../../rules/statutes'
import { formatDateInt } from '../../format'
import type { Dispatch, View } from '../view'
import { STATUS_LABEL } from '../labels'

const RULE_LINK_LABEL = 'Source'

/** Case-scoped Rules tab: shows ONLY the rules evaluated for the active case — never other clients. */
export function CaseRulesPanel({ v, dispatch }: { v: View; dispatch: Dispatch }) {
  const { f, s, determinations, obligations } = v
  const applies = determinations.filter((d) => d.applies)
  const excluded = determinations.filter((d) => !d.applies)

  const ack = (rule_id: RuleId) => {
    const action: ReviewerAction = {
      type: 'ACK_RULE',
      rule_id,
      rationale: `Confirmed ${STATUTES[rule_id].citation} applies to ${f.id} (${f.client.display_name}).`,
      rationale_source: 'SUGGESTED',
    }
    dispatch(action)
  }

  return (
    <article className="lin-doc lin-case-rules" data-testid="case-rules">
      <h2 className="lin-h2">Rules for {f.client.display_name}</h2>
      <p className="lin-sub lin-rules-sub">
        {applies.length} rule{applies.length === 1 ? ' applies' : 's apply'} under the selected firm regime; {excluded.length} ruled out.
      </p>

      <section className="lin-sec" aria-labelledby="cr-applies-h">
        <h3 className="lin-h" id="cr-applies-h">
          Applies to this case <span className="lin-h-meta lin-num">{applies.length}</span>
        </h3>
        {applies.length === 0 ? (
          <p className="lin-note">No statutory or firm hold rules apply to this case under the selected regime.</p>
        ) : (
          <ul className="lin-rule-list" data-testid="rules-applied">
            {applies.map((d) => {
              const st = STATUTES[d.rule_id]
              const obs = obligations.filter((o) => o.rule_id === d.rule_id)
              const acked = s.rules_acked.includes(d.rule_id)
              return (
                <li key={d.rule_id} className="lin-rule-card" data-rule={d.rule_id} data-acked={acked}>
                  <div className="lin-rule-top">
                    <div>
                      <p className="lin-rule-cite">{st.citation}</p>
                      <p className="lin-rule-title">{st.title}</p>
                    </div>
                    <button
                      type="button"
                      className={acked ? 'lin-rule-badge' : 'btn btn-quiet lin-rule-ack'}
                      disabled={acked}
                      data-testid={`ack-rule-${d.rule_id}`}
                      onClick={() => ack(d.rule_id)}
                    >
                      {acked ? 'Acknowledged' : 'Acknowledge'}
                    </button>
                  </div>
                  <p className="lin-rule-why">{d.reason}</p>
                  <p className="lin-rule-summary">
                    {st.summary}{' '}
                    {st.source_url && (
                      <a href={st.source_url} target="_blank" rel="noreferrer" className="lin-rule-link">
                        {RULE_LINK_LABEL}
                      </a>
                    )}
                  </p>
                  {obs.length > 0 && (
                    <ul className="lin-rule-obs" aria-label={`Deadlines under ${st.citation}`}>
                      {obs.map((o) => (
                        <li key={o.id} data-status={o.status}>
                          <span>{o.label}</span>
                          <span className="lin-num lin-rule-due">
                            {o.due_date !== null ? formatDateInt(o.due_date).replace(/, \d{4}$/, '') : STATUS_LABEL[o.status]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="lin-sec" aria-labelledby="cr-excluded-h">
        <details className="lin-raw" data-testid="rules-excluded-fold">
          <summary id="cr-excluded-h">
            Rules that do not apply ({excluded.length})
          </summary>
          <ul className="lin-rule-list lin-rule-list-muted">
            {excluded.map((d) => {
              const st = STATUTES[d.rule_id]
              return (
                <li key={d.rule_id} className="lin-rule-card lin-rule-muted" data-rule={d.rule_id}>
                  <p className="lin-rule-cite">{st.citation}</p>
                  <p className="lin-rule-why">{d.reason}</p>
                </li>
              )
            })}
          </ul>
        </details>
      </section>
    </article>
  )
}
