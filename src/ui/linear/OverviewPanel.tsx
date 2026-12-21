import { useLayoutEffect, useRef, useState, lazy, Suspense } from 'react'
import { ArrowRight } from 'lucide-react'
import type { ReviewerAction } from '../../types'
import { usd } from '../../format'
import { deskState } from '../../state/selectors'
import { structuringAggregate } from '../../rules/engine'
import { structuringLabel, type MatrixColumn, type Telemetry } from '../../desk/model'
import { ActionRow } from '../../desk/DetailBar'
import { GATE_CHECKLISTS } from '../../fixtures/gateChecklists'
import { LockVaultBadge, ShieldCheckBadge } from '../AnimatedIcons'
import { gsap, MOTION, shouldAnimate } from '../motion'
import type { Dispatch, View } from '../view'
import type { LinearTab } from './LinearView'
import { GateChecklistAction } from './GateChecklistAction'
import { approveBar, checkProgress, chips, deadlinePlan, STATE_PLAIN, summary, verdict, type CellRow } from './overview'

const ApproveShaderBorder = lazy(() => import('./ApproveShaderBorder').then((m) => ({ default: m.ApproveShaderBorder })))

/** First-principles Overview: plain verdict, real changes, calendar deadlines (no fake slider theater), checklist, Approve bar. */
export function Overview({ v, dispatch, telemetry, columns, onTab }: { v: View; dispatch: Dispatch; telemetry: Telemetry; columns: MatrixColumn[]; onTab: (t: LinearTab) => void }) {
  const { f, s } = v
  const [open, setOpen] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectText, setRejectText] = useState('')
  const onAction = (steps: ReviewerAction[]) => {
    const returnTo = open
    steps.forEach((a) => dispatch(a))
    setOpen(null)
    if (returnTo) {
      requestAnimationFrame(() => {
        rootRef.current?.querySelector<HTMLElement>(`[data-testid="check-${returnTo}"] .lin-check-row`)?.focus()
      })
    }
  }
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id))
  const actions = (r: CellRow) => {
    const isOpen = open === r.cell.id
    const spec = GATE_CHECKLISTS[r.cell.id]
    return (
      <div
        key={r.cell.id}
        className="lin-curtain"
        data-open={isOpen || undefined}
        aria-hidden={!isOpen || undefined}
        inert={!isOpen || undefined}
      >
        <div className="lin-curtain-inner">
          <div className="lin-acts" data-testid={isOpen ? `acts-${r.cell.id}` : undefined}>
            {r.cell.actions.length ? (
              spec ? (
                <GateChecklistAction
                  key={`${s.case_id}-${r.cell.id}`}
                  actions={r.cell.actions}
                  spec={spec}
                  state={s}
                  onAction={onAction}
                />
              ) : (
                r.cell.actions.map((a) => (
                  <ActionRow
                    key={`${s.case_id}-${r.cell.id}-${a.label}`}
                    a={a}
                    state={s}
                    onAction={onAction}
                    label={a.label === 'Place hold' ? 'Place Hold' : undefined}
                    className="lin-act"
                  />
                ))
              )
            ) : (
              <p className="lin-note">{r.cell.why}</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  const changed = f.delta.filter((d) => d.changed)
  const unchanged = f.delta.filter((d) => !d.changed)
  const agg = structuringAggregate(f, s)
  const plan = deadlinePlan(v, columns)
  const prog = checkProgress(columns, v)
  const checks = prog.items
  const bar = approveBar(columns, v)
  const totalReq = prog.total
  const doneReq = prog.done

  // Lightning-speed GSAP payoffs: case switch directional arrival (skipped on keyboard!), structuring row stagger, reject shake.
  const rootRef = useRef<HTMLElement>(null)
  const structRowsRef = useRef<HTMLTableSectionElement>(null)
  const approveRef = useRef<HTMLDivElement>(null)
  const didMount = useRef(false)
  useLayoutEffect(() => {
    if (!rootRef.current) return
    if (!didMount.current) {
      didMount.current = true
      if (!shouldAnimate(true)) return
      gsap.fromTo(
        rootRef.current,
        { opacity: 0, x: 10, filter: 'blur(2px)' },
        { opacity: 1, x: 0, filter: 'blur(0px)', duration: MOTION.std, ease: MOTION.ease, clearProps: 'transform,filter' },
      )
    }
  }, [])
  useLayoutEffect(() => {
    if (!agg || !structRowsRef.current || !shouldAnimate()) return
    gsap.fromTo(
      structRowsRef.current.querySelectorAll('tr'),
      { opacity: 0, y: 8, filter: 'blur(2px)' },
      { opacity: 1, y: 0, filter: 'blur(0px)', duration: MOTION.std, stagger: MOTION.stagger, ease: MOTION.ease, clearProps: 'transform,filter' },
    )
  }, [agg !== null])
  useLayoutEffect(() => {
    if (bar.status !== 'rejected' || !approveRef.current || !shouldAnimate()) return
    gsap.fromTo(approveRef.current, { x: -5 }, { x: 0, duration: 0.24, ease: 'elastic.out(1.2, 0.35)' })
  }, [bar.status])

  const maxSpan = plan.milestones.length ? Math.max(plan.milestones[plan.milestones.length - 1].bd, 15) : 15
  const progressPct = plan.placed ? Math.min(100, Math.max(0, (s.scrub_bd / maxSpan) * 100)) : 0

  return (
    <article ref={rootRef} className="lin-doc lin-ov" data-testid="overview" data-desk={deskState(f, s)}>
      <h2 className="lin-title" data-testid="verdict">
        {verdict(v)}
      </h2>
      <p className="lin-sub" data-testid="summary">
        {summary(v)}
      </p>
      <ul className="lin-chips" aria-label="Case status" data-testid="chip-row">
        {chips(v, telemetry).map((c) => {
          const jump =
            c.id === 'tc' && f.trusted_contact
              ? { label: 'View Flow', fn: () => onTab('flow') }
              : c.id === 'aggregate'
                ? { label: 'View Signals', fn: () => onTab('signals') }
                : c.id === 'signal'
                  ? { label: 'Open Signals', fn: () => onTab('signals') }
                  : c.id === 'ledger'
                    ? { label: 'Open Activity', fn: () => onTab('activity') }
                    : c.id === 'deadline'
                      ? { label: 'Jump to Deadlines', fn: () => document.getElementById('ov-deadlines-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
                      : null
          return (
            <li
              key={c.id}
              className={`lin-chip${c.id === 'aggregate' ? ' lin-chip-enter' : ''}`}
              data-wash={c.wash ?? undefined}
              data-testid={`chip-${c.id}`}
            >
              {jump ? (
                <button type="button" className="lin-chip-btn" title={jump.label} onClick={jump.fn}>
                  {c.wash && <span className="lin-dot" data-wash={c.wash} aria-hidden="true" />}
                  {c.label}
                </button>
              ) : (
                <>
                  {c.wash && <span className="lin-dot" data-wash={c.wash} aria-hidden="true" />}
                  {c.label}
                </>
              )}
            </li>
          )
        })}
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
                  <span className="lin-diff-before">{agg && d.field === 'Wire beneficiary' ? `${agg.count} prior transfers (5 bd)` : d.before}</span>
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
            <div className="lin-struct-curtain" data-open={!!agg || undefined} aria-hidden={!agg || undefined} inert={!agg || undefined}>
              <div className="lin-struct-curtain-inner">
                {f.structuring && (
                  <div className="lin-struct-panel" data-testid={agg ? 'structuring-detail' : undefined}>
                    <table className="lin-diff lin-struct-table">
                      <thead>
                        <tr>
                          <th scope="col">Account</th>
                          <th scope="col">Rail &amp; payee</th>
                          <th scope="col" className="lin-diff-when">When</th>
                          <th scope="col" className="lin-diff-amt">Amount</th>
                        </tr>
                      </thead>
                      <tbody ref={structRowsRef}>
                        {f.structuring.transfers.map((tr) => (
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
                      <strong>{usd(agg ? agg.aggregate_usd : 0)}</strong>{' '}
                      prior + <strong>{usd(f.event.amount_usd)}</strong> today ={' '}
                      <strong>{usd((agg ? agg.aggregate_usd : 0) + f.event.amount_usd)}</strong>{' '}
                      total across {agg ? agg.account_count : 3} accounts. Every prior transfer stayed under the{' '}
                      {usd(f.structuring.firm_callback_threshold_usd)} single-transfer callback threshold.
                    </p>
                  </div>
                )}
              </div>
            </div>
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
          <p className="lin-note">No FINRA 2165 or California elder-abuse hold clock applies to this case. Standard firm review governs approval.</p>
        ) : plan.closed ? (
          <p className="lin-note">{plan.closedLabel}</p>
        ) : (
          <div className="lin-deadlines" data-testid="deadlines">
            <p className="lin-note lin-deadline-status">
              {plan.placed && <LockVaultBadge trigger={plan.placed} size={14} />}
              <span>
                {plan.placed
                  ? `Hold active since ${shortAnchor(plan.anchorDate)}. Current binding deadline: ${plan.bindingDate}.`
                  : `If you place a hold on ${plan.anchorDate}:`}
              </span>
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
                  disabled={s.role === 'OPS_ANALYST'}
                  aria-expanded={s.role !== 'OPS_ANALYST' && open === plan.placeRow.cell.id}
                  onClick={() => toggle(plan.placeRow!.cell.id)}
                >
                  Place Hold
                </button>
                {s.role === 'OPS_ANALYST' && <span className="lin-h-meta">Requires Principal · S24 or CCO role</span>}
                {s.role !== 'OPS_ANALYST' && actions(plan.placeRow)}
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

            {plan.placed ? (
              <div className="lin-bounds" data-testid="clock-boundaries">
                <span className="lin-bounds-k">Test statutory cutoff:</span>
                <div className="lin-bounds-row">
                  {(() => {
                    const p = s.hold.placed_bd ?? 0
                    const exp = s.hold.expires_bd ?? p + 15
                    const seen = new Set<number>()
                    return [
                      { bd: p, label: `Day ${p} · Placed` },
                      { bd: p + 2, label: `Day ${p + 2} · Notice due` },
                      { bd: exp + 1, label: `Day ${exp + 1} · Hold expired` },
                    ].filter((b) => (seen.has(b.bd) ? false : (seen.add(b.bd), true)))
                  })().map((b) => (
                    <button
                      key={b.bd}
                      type="button"
                      className="btn btn-quiet lin-bound-btn"
                      aria-pressed={s.scrub_bd === b.bd}
                      data-testid={`jump-bd-${b.bd}`}
                      onClick={() => dispatch({ type: 'SCRUB_TO', bd: b.bd })}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="lin-note">Place a hold above to start the statutory clock and test deadline cutoffs.</p>
            )}
          </div>
        )}
      </section>

      <section className="lin-sec" aria-labelledby="ov-req-h">
        <h3 className="lin-h" id="ov-req-h">
          Before you can approve{' '}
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
                    <span className="lin-check-static-right">
                      <span className="lin-check-state" data-wash={r.wash ?? undefined}>
                        {STATE_PLAIN[r.cell.state]}
                      </span>
                      {(r.cell.id === 'signal' || r.cell.id === 'chain') && (
                        <a
                          href={`#${r.cell.id === 'signal' ? 'signals' : 'activity'}`}
                          className="lin-row-jump"
                          onClick={(e) => {
                            e.preventDefault()
                            onTab(r.cell.id === 'signal' ? 'signals' : 'activity')
                          }}
                        >
                          {r.cell.id === 'signal' ? 'Signals →' : 'Activity →'}
                        </a>
                      )}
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
                <span className="lin-check-label">CCO escalation before approval</span>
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

      <div ref={approveRef} className="lin-approve" data-status={bar.status} data-testid="approve-bar">
        {(bar.status === 'ready' || bar.status === 'released' || bar.status === 'rejected') && (
          <Suspense fallback={null}>
            <ApproveShaderBorder status={bar.status} />
          </Suspense>
        )}
        <p className="lin-approve-status">
          {bar.status === 'released' ? (
            <ShieldCheckBadge trigger={bar.status} size={16} />
          ) : (
            <span className="lin-dot" data-wash={bar.status === 'blocked' || bar.status === 'rejected' ? 'error' : 'success'} aria-hidden="true" />
          )}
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
        {bar.status !== 'released' && bar.status !== 'rejected' && (
          <div
            className="lin-curtain lin-reject-curtain"
            data-open={rejectOpen || undefined}
            aria-hidden={!rejectOpen || undefined}
            inert={!rejectOpen || undefined}
          >
            <div className="lin-curtain-inner">
              <div className="lin-reject-box" data-testid={rejectOpen ? 'reject-box' : undefined}>
                <label className="desk-reason">
                  <span className="desk-reason-k">Reason for rejection / exception (min 20 characters)</span>
                  <textarea value={rejectText} rows={4} data-testid="reason-Reject" onChange={(e) => setRejectText(e.target.value)} />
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
            </div>
          </div>
        )}
      </div>
    </article>
  )
}

const shortAnchor = (d: string) => d.replace(/, \d{4}$/, '')
