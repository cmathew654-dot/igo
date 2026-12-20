import { useState, type CSSProperties } from 'react'
import { ArrowRight } from 'lucide-react'
import type { ReviewerAction } from '../../types'
import { usd } from '../../format'
import { deskState } from '../../state/selectors'
import { structuringAggregate } from '../../rules/engine'
import { structuringLabel, type MatrixColumn, type Telemetry } from '../../desk/model'
import { ActionRow } from '../../desk/DetailBar'
import { MAX_SCRUB_BD } from '../../desk/FlowControls'
import type { Dispatch, View } from '../view'
import { approveBar, checklist, chips, deadlinePlan, STATE_PLAIN, summary, verdict, type CellRow } from './overview'

/** First-principles Overview: plain verdict, real changes, calendar deadlines (no fake slider theater), checklist, Approve bar. */
export function Overview({ v, dispatch, telemetry, columns }: { v: View; dispatch: Dispatch; telemetry: Telemetry; columns: MatrixColumn[] }) {
  const { f, s } = v
  const [open, setOpen] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectText, setRejectText] = useState('')
  const onAction = (steps: ReviewerAction[]) => {
    steps.forEach((a) => dispatch(a))
    setOpen(null)
  }
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id))
  const actions = (r: CellRow) =>
    open === r.cell.id && (
      <div key={r.cell.id} className="lin-acts" data-testid={`acts-${r.cell.id}`}>
        {r.cell.actions.length ? (
          r.cell.actions.map((a) => <ActionRow key={`${s.case_id}-${r.cell.id}-${a.label}`} a={a} state={s} onAction={onAction} className="lin-act" />)
        ) : (
          <p className="lin-note">{r.cell.why}</p>
        )}
      </div>
    )

  const changed = f.delta.filter((d) => d.changed)
  const unchanged = f.delta.filter((d) => !d.changed)
  const agg = structuringAggregate(f, s)
  const plan = deadlinePlan(v, columns)
  const checks = checklist(columns, plan.placed)
  const bar = approveBar(columns, v)
  const totalReq = checks.length + (bar.needsCco ? 1 : 0)
  const doneReq = checks.filter((r) => r.cell.state === 'CLEARED' || r.cell.state === 'SUPPRESSED').length

  const maxSpan = plan.milestones.length ? Math.max(plan.milestones[plan.milestones.length - 1].bd, 15) : 15
  const progressPct = plan.placed ? Math.min(100, Math.max(0, (s.scrub_bd / maxSpan) * 100)) : 0

  return (
    <article className="lin-doc lin-ov" data-testid="overview" data-desk={deskState(f, s)}>
      <h2 className="lin-title" data-testid="verdict">
        {verdict(v)}
      </h2>
      <p className="lin-sub" data-testid="summary">
        {summary(v)}
      </p>
      <ul className="lin-chips" aria-label="Case status" data-testid="chip-row">
        {chips(v, telemetry).map((c) => (
          <li
            key={c.id}
            className="lin-chip"
            data-wash={c.wash ?? undefined}
            data-testid={`chip-${c.id}`}
          >
            {c.wash && <span className="lin-dot" data-wash={c.wash} aria-hidden="true" />}
            {c.label}
          </li>
        ))}
      </ul>

      <section className="lin-sec" aria-labelledby="ov-diff-h">
        <h3 className="lin-h" id="ov-diff-h">
          What changed <span className="lin-h-meta">{changed.length} change{changed.length === 1 ? '' : 's'}</span>
        </h3>
        <table className="lin-diff" data-testid="diff">
          <thead>
            <tr>
              <th scope="col">Detail</th>
              <th scope="col">Before → Requested</th>
              <th scope="col" className="lin-diff-when">
                When
              </th>
            </tr>
          </thead>
          <tbody>
            {changed.map((d) => (
              <tr key={d.field} data-severity={d.severity}>
                <th scope="row">{d.field}</th>
                <td>
                  <span className="lin-diff-before">{agg && d.field === 'Wire beneficiary' ? `${agg.count} prior transfers (test)` : d.before}</span>
                  <ArrowRight size={12} strokeWidth={1.75} aria-label="to" className="lin-diff-arrow" />
                  <span className="lin-diff-req">{d.requested}</span>
                </td>
                <td className="lin-diff-when">{d.changed_hours_ago !== null ? `${d.changed_hours_ago} h ago` : 'This request'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {unchanged.length > 0 && (
          <details className="lin-raw lin-unchanged">
            <summary>{unchanged.length} unchanged detail{unchanged.length === 1 ? '' : 's'}</summary>
            <ul className="lin-unchanged-list">
              {unchanged.map((d) => (
                <li key={d.field}>
                  <span>{d.field}</span>
                  <span className="lin-h-meta">{d.requested}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {f.structuring && (
          <div className="lin-struct-box">
            <label className="lin-switch" data-testid="structuring-toggle">
              <input type="checkbox" role="switch" checked={s.structuring_on} onChange={(e) => dispatch({ type: 'TOGGLE_STRUCTURING', on: e.target.checked })} />
              <span className="lin-switch-track" aria-hidden="true" />
              <span>{structuringLabel(f.structuring)}</span>
            </label>
            {agg && (
              <div className="lin-struct-panel" data-testid="structuring-detail">
                <table className="lin-diff lin-struct-table">
                  <thead>
                    <tr>
                      <th scope="col">Account</th>
                      <th scope="col">Rail &amp; payee</th>
                      <th scope="col" className="lin-diff-when">When</th>
                      <th scope="col" className="lin-diff-amt">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agg.transfers.map((tr) => (
                      <tr key={`${tr.account}-${tr.days_ago}`}>
                        <th scope="row">{tr.account}</th>
                        <td>{tr.rail} · {tr.payee}</td>
                        <td className="lin-diff-when">{tr.days_ago}d ago</td>
                        <td className="lin-diff-amt lin-num">{usd(tr.amount_usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="lin-struct-note">
                  <strong>{usd(agg.aggregate_usd)}</strong> prior + <strong>{usd(f.event.amount_usd)}</strong> today ={' '}
                  <strong>{usd(agg.aggregate_usd + f.event.amount_usd)}</strong> total across {agg.account_count} accounts. Every prior transfer stayed under the{' '}
                  {usd(agg.threshold_usd)} single-transfer callback threshold.
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="lin-sec" aria-labelledby="ov-deadlines-h">
        <h3 className="lin-h" id="ov-deadlines-h">
          Deadlines
          <span className="lin-h-meta lin-num">
            {plan.placed ? (
              <>
                <span data-testid="sim-day">Day {s.scrub_bd}</span> · {v.dateOfBd(s.scrub_bd)}
              </>
            ) : (
              plan.anchorDate
            )}
          </span>
        </h3>

        {!plan.applicable ? (
          <p className="lin-note">No FINRA 2165 or California elder-abuse hold clock applies to this case. Standard firm review governs release.</p>
        ) : (
          <div className="lin-deadlines" data-testid="deadlines">
            <p className="lin-note">
              {plan.placed
                ? `Hold active since ${shortAnchor(plan.anchorDate)}. Current binding deadline: ${plan.bindingDate}.`
                : `If you place a hold on ${plan.anchorDate}:`}
            </p>

            {plan.placed && (
              <div className="lin-tracker" role="progressbar" aria-valuemin={0} aria-valuemax={maxSpan} aria-valuenow={Math.min(s.scrub_bd, maxSpan)} aria-label="Hold progress">
                <span className="lin-tracker-fill" style={{ width: `${progressPct}%` }} />
              </div>
            )}

            <ol className="lin-milestones" data-placed={plan.placed}>
              {plan.milestones.map((m) => (
                <li key={m.id} className="lin-ms" data-done={m.done} data-active={m.active}>
                  <span className="lin-ms-dot" aria-hidden="true" />
                  <span className="lin-ms-date lin-num">{m.date}</span>
                  <span className="lin-ms-label">{m.label}</span>
                </li>
              ))}
            </ol>

            {plan.extSummary && <p className="lin-note lin-ext-note">{plan.extSummary}</p>}

            {!plan.placed && plan.placeRow && (
              <div className="lin-deadline-cta">
                <button
                  type="button"
                  className="btn btn-primary lin-approve-btn"
                  data-testid={`clock-${plan.placeRow.cell.id}`}
                  aria-expanded={open === plan.placeRow.cell.id}
                  onClick={() => toggle(plan.placeRow!.cell.id)}
                >
                  Place Hold
                </button>
                {s.role === 'OPS_ANALYST' && <span className="lin-h-meta">Requires Principal · S24 or CCO role</span>}
                {actions(plan.placeRow)}
              </div>
            )}

            {plan.placed && plan.nextRows.length > 0 && (
              <div className="lin-deadline-next">
                <div className="lin-clock-acts">
                  {plan.nextRows.map((r) => (
                    <button
                      key={r.cell.id}
                      type="button"
                      className="lin-cpill"
                      data-state={r.cell.state}
                      data-wash={r.wash ?? undefined}
                      data-testid={`clock-${r.cell.id}`}
                      aria-expanded={open === r.cell.id}
                      onClick={() => toggle(r.cell.id)}
                    >
                      <span className="lin-cpill-k">{r.label}</span>
                      <span className="lin-cpill-sub">{r.cell.sub}</span>
                    </button>
                  ))}
                </div>
                {plan.nextRows.map((r) => actions(r))}
              </div>
            )}
          </div>
        )}

        <details className="lin-raw lin-demo-date" data-testid="demo-date-fold">
          <summary>Preview a future date</summary>
          <div className="lin-demo-date-body">
            <p className="lin-note lin-num">
              Previewing <strong {...(!plan.placed ? { 'data-testid': 'sim-day' } : {})}>Day {s.scrub_bd}</strong> · {v.dateOfBd(s.scrub_bd)}
              {plan.bindingBd !== null && plan.bindingDate && ` (hold expires Day ${plan.bindingBd} · ${plan.bindingDate})`}
            </p>
            <div className="lin-scrub" style={{ '--p': s.scrub_bd / MAX_SCRUB_BD } as CSSProperties}>
              <input
                id="scrubber"
                type="range"
                min={0}
                max={MAX_SCRUB_BD}
                step={1}
                value={s.scrub_bd}
                data-testid="scrubber"
                aria-label="Simulate business days forward"
                aria-valuetext={`Day ${s.scrub_bd}, ${v.dateOfBd(s.scrub_bd)}`}
                onChange={(e) => dispatch({ type: 'SCRUB_TO', bd: Math.min(Math.max(Number(e.target.value), 0), MAX_SCRUB_BD) })}
              />
            </div>
          </div>
        </details>
      </section>

      <section className="lin-sec" aria-labelledby="ov-req-h">
        <h3 className="lin-h" id="ov-req-h">
          Before you can release{' '}
          <span className="lin-h-meta lin-num">
            {doneReq} of {totalReq} done
          </span>
        </h3>
        <ul className="lin-checks">
          {checks.map((r) => {
            const interactive = r.cell.actions.length > 0
            return (
              <li key={r.cell.id} data-testid={`check-${r.cell.id}`} data-state={r.cell.state}>
                {interactive ? (
                  <button type="button" className="lin-check-row" aria-expanded={open === r.cell.id} onClick={() => toggle(r.cell.id)}>
                    <span className="lin-check" data-on={r.cell.state === 'CLEARED' || r.cell.state === 'SUPPRESSED'} aria-hidden="true">
                      <svg viewBox="0 0 14 14" width="14" height="14">
                        <path d="M3.5 7.2 6 9.6l4.5-5" />
                      </svg>
                    </span>
                    <span className="lin-check-label">{r.label}</span>
                    <span className="lin-check-sub">{r.cell.sub}</span>
                    <span className="lin-check-state" data-wash={r.wash ?? undefined}>
                      {STATE_PLAIN[r.cell.state]}
                    </span>
                  </button>
                ) : (
                  <div className="lin-check-row lin-check-static">
                    <span className="lin-check" data-on={r.cell.state === 'CLEARED' || r.cell.state === 'SUPPRESSED'} aria-hidden="true">
                      <svg viewBox="0 0 14 14" width="14" height="14">
                        <path d="M3.5 7.2 6 9.6l4.5-5" />
                      </svg>
                    </span>
                    <span className="lin-check-label">{r.label}</span>
                    <span className="lin-check-sub">{r.cell.sub}</span>
                    <span className="lin-check-state" data-wash={r.wash ?? undefined}>
                      {STATE_PLAIN[r.cell.state]}
                    </span>
                  </div>
                )}
                {interactive && actions(r)}
              </li>
            )
          })}
          {bar.needsCco && (
            <li data-testid="check-cco-escalation" data-state="BLOCKED">
              <div className="lin-check-row lin-check-static">
                <span className="lin-check" data-on="false" aria-hidden="true">
                  <svg viewBox="0 0 14 14" width="14" height="14">
                    <path d="M3.5 7.2 6 9.6l4.5-5" />
                  </svg>
                </span>
                <span className="lin-check-label">CCO escalation before release</span>
                <span className="lin-check-sub">Required while a statutory hold is active</span>
                {s.role === 'CCO_COMPLIANCE' ? (
                  <button
                    type="button"
                    className="btn btn-quiet lin-cco-btn"
                    data-testid="btn-cco-escalate"
                    onClick={() =>
                      dispatch({
                        type: 'CCO_ESCALATE',
                        rationale: `CCO reviewed active statutory hold on ${f.id} (${f.client.display_name}).`,
                        rationale_source: 'SUGGESTED',
                      })
                    }
                  >
                    Escalate to CCO
                  </button>
                ) : (
                  <span className="lin-check-state" data-wash="error">
                    CCO role
                  </span>
                )}
              </div>
            </li>
          )}
        </ul>
      </section>

      <div className="lin-approve" data-status={bar.status} data-testid="approve-bar">
        <p className="lin-approve-status">
          <span className="lin-dot" data-wash={bar.status === 'blocked' || bar.status === 'rejected' ? 'error' : 'success'} aria-hidden="true" />
          <span data-testid="approve-status" title={bar.why || undefined}>
            {bar.text}
          </span>
        </p>
        {bar.status !== 'released' && bar.status !== 'rejected' && (
          <button
            type="button"
            className="btn btn-quiet lin-reject-btn"
            data-testid="btn-reject-open"
            onClick={() => setRejectOpen((o) => !o)}
          >
            {v.f.event.type === 'FULL_ACAT_OUT' ? 'Take exception' : 'Reject'}
          </button>
        )}
        {bar.status === 'blocked' && (
          <button type="button" className="btn btn-primary lin-approve-btn" disabled data-testid="action-Approve">
            {bar.label}
          </button>
        )}
        {bar.status === 'ready' && bar.action && <ActionRow key={`${s.case_id}-approve`} a={bar.action} state={s} onAction={onAction} label={bar.label} className="lin-act lin-approve-act" />}
        {rejectOpen && bar.status !== 'released' && bar.status !== 'rejected' && (
          <div className="lin-reject-box" data-testid="reject-box">
            <label className="desk-reason">
              <span className="desk-reason-k">Reason for rejection / exception (min 20 characters)</span>
              <textarea value={rejectText} rows={2} data-testid="reason-Reject" onChange={(e) => setRejectText(e.target.value)} />
            </label>
            <div className="desk-action-row">
              <button
                type="button"
                className="btn btn-primary lin-approve-btn"
                data-testid="action-Reject"
                disabled={s.role === 'OPS_ANALYST' || rejectText.trim().length < 20}
                onClick={() => {
                  dispatch({ type: 'REJECT_REQUEST', rationale: rejectText.trim(), rationale_source: 'TYPED' })
                  setRejectOpen(false)
                  setRejectText('')
                }}
              >
                Confirm {v.f.event.type === 'FULL_ACAT_OUT' ? 'exception' : 'rejection'}
              </button>
              {s.role === 'OPS_ANALYST' && <span className="lin-h-meta">Requires Principal · S24 or CCO role</span>}
            </div>
          </div>
        )}
      </div>
    </article>
  )
}

const shortAnchor = (d: string) => d.replace(/, \d{4}$/, '')
