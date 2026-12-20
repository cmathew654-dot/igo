import { useState, type CSSProperties } from 'react'
import { ArrowRight } from 'lucide-react'
import type { ReviewerAction } from '../../types'
import { usd } from '../../format'
import { deskState } from '../../state/selectors'
import { structuringAggregate } from '../../rules/engine'
import type { MatrixColumn, Telemetry } from '../../desk/model'
import { ActionRow } from '../../desk/DetailBar'
import { MAX_SCRUB_BD } from '../../desk/FlowControls'
import { CASE_CLASS_LABEL } from '../labels'
import type { Dispatch, View } from '../view'
import { approveBar, checklist, chips, clockCells, clockTicks, verdict, type CellRow } from './overview'

/** Linear Overview: verdict, chips, diff, statutory clock, requirements, Approve bar. Every action is a buildMatrix cell's. */
export function Overview({ v, dispatch, telemetry, columns }: { v: View; dispatch: Dispatch; telemetry: Telemetry; columns: MatrixColumn[] }) {
  const { f, s } = v
  // one open row across clock and checklist, so two cells offering the same action never mount twice
  const [open, setOpen] = useState<string | null>(null)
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
  const agg = structuringAggregate(f, s)
  const binding = s.hold.stage === 'NONE' || s.hold.stage === 'RELEASED' ? null : s.hold.expires_bd
  const clock = clockCells(columns)
  const checks = checklist(columns)
  const bar = approveBar(columns, v)

  return (
    <article className="lin-doc lin-ov" data-testid="overview" data-desk={deskState(f, s)}>
      <h2 className="lin-title" data-testid="verdict">
        {verdict(v)}
      </h2>
      <p className="lin-sub">
        {f.title} · {CASE_CLASS_LABEL[v.cls]}
      </p>
      <ul className="lin-chips" aria-label="Case status" data-testid="chip-row">
        {chips(v, telemetry).map((c) => (
          <li
            key={c.id}
            className="lin-chip"
            data-wash={c.wash ?? undefined}
            data-scan={c.id === 'signal' && s.signal === null ? 'true' : undefined}
            data-testid={`chip-${c.id}`}
          >
            {c.wash && <span className="lin-dot" data-wash={c.wash} aria-hidden="true" />}
            {c.label}
          </li>
        ))}
      </ul>

      <section className="lin-sec" aria-labelledby="ov-diff-h">
        <h3 className="lin-h" id="ov-diff-h">
          Requested changes <span className="lin-h-meta">{changed.length} of {f.delta.length} fields</span>
        </h3>
        <table className="lin-diff" data-testid="diff">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before → Requested</th>
              <th scope="col" className="lin-diff-when">
                Changed
              </th>
            </tr>
          </thead>
          <tbody>
            {changed.map((d) => (
              <tr key={d.field} data-severity={d.severity}>
                <th scope="row">{d.field}</th>
                <td>
                  <span className="lin-diff-before">{d.before}</span>
                  <ArrowRight size={12} strokeWidth={1.75} aria-label="to" className="lin-diff-arrow" />
                  <span className="lin-diff-req">{d.requested}</span>
                </td>
                <td className="lin-diff-when">{d.changed_hours_ago !== null ? `${d.changed_hours_ago} h ago` : 'This request'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {f.structuring && (
          <label className="lin-switch" data-testid="structuring-toggle">
            <input type="checkbox" role="switch" checked={s.structuring_on} onChange={(e) => dispatch({ type: 'TOGGLE_STRUCTURING', on: e.target.checked })} />
            <span className="lin-switch-track" aria-hidden="true" />
            <span>
              Simulate {f.structuring.split_count} × {usd(f.structuring.split_amount_usd)} split wires
              {agg && <span className="lin-switch-meta"> · rolling {f.structuring.window_bd}-bd {usd(agg.aggregate_usd)}</span>}
            </span>
          </label>
        )}
      </section>

      <section className="lin-sec" aria-labelledby="ov-clock-h">
        <h3 className="lin-h" id="ov-clock-h">
          <label htmlFor="scrubber">Statutory clock</label>
          <span className="lin-h-meta lin-num">
            <span data-testid="sim-day">Day {s.scrub_bd}</span> · {v.dateOfBd(s.scrub_bd)}
          </span>
        </h3>
        <div className="lin-scrub" style={{ '--p': s.scrub_bd / MAX_SCRUB_BD } as CSSProperties}>
          <input
            id="scrubber"
            type="range"
            min={0}
            max={MAX_SCRUB_BD}
            step={1}
            value={s.scrub_bd}
            data-testid="scrubber"
            aria-valuetext={`Day ${s.scrub_bd}, ${v.dateOfBd(s.scrub_bd)}`}
            onChange={(e) => dispatch({ type: 'SCRUB_TO', bd: Math.min(Math.max(Number(e.target.value), 0), MAX_SCRUB_BD) })}
          />
          <div className="lin-ticks" aria-hidden="true" data-armed={s.hold.placed_bd !== null}>
            {clockTicks(s.hold.placed_bd).map((t) => (
              <span key={t.bd} className="lin-tick" data-past={s.scrub_bd >= t.bd} style={{ '--x': t.x } as CSSProperties}>
                {t.bd}
              </span>
            ))}
            {binding !== null && binding <= MAX_SCRUB_BD && <span className="lin-bind" style={{ '--x': binding / MAX_SCRUB_BD } as CSSProperties} />}
          </div>
        </div>
        {binding !== null && (
          <p className="lin-note lin-num" data-testid="binding-deadline">
            Binds Day {binding} · {v.dateOfBd(binding)}
          </p>
        )}
        <ul className="lin-clock-acts" aria-label="Hold and extensions">
          {clock.map((r) => (
            <li key={r.cell.id}>
              <button
                type="button"
                className="lin-cpill"
                data-state={r.cell.state}
                data-wash={r.wash ?? undefined}
                data-testid={`clock-${r.cell.id}`}
                disabled={r.quiet || !r.cell.actions.length}
                aria-expanded={r.quiet || !r.cell.actions.length ? undefined : open === r.cell.id}
                title={r.cell.label}
                onClick={() => toggle(r.cell.id)}
              >
                <span className="lin-cpill-k">{r.label}</span>
                <span className="lin-cpill-sub">{r.cell.sub}</span>
              </button>
            </li>
          ))}
        </ul>
        {clock.map((r) => actions(r))}
      </section>

      <section className="lin-sec" aria-labelledby="ov-req-h">
        <h3 className="lin-h" id="ov-req-h">
          Requirements{' '}
          <span className="lin-h-meta lin-num">
            {checks.filter((r) => r.cell.state === 'CLEARED').length} of {checks.length} cleared
          </span>
        </h3>
        <ul className="lin-checks">
          {checks.map((r) => (
            <li key={r.cell.id} data-testid={`check-${r.cell.id}`} data-state={r.cell.state}>
              <button type="button" className="lin-check-row" aria-expanded={open === r.cell.id} onClick={() => toggle(r.cell.id)}>
                <span className="lin-check" data-on={r.cell.state === 'CLEARED'} aria-hidden="true">
                  <svg viewBox="0 0 14 14" width="14" height="14">
                    <path d="M3.5 7.2 6 9.6l4.5-5" />
                  </svg>
                </span>
                <span className="lin-check-label">{r.label}</span>
                <span className="lin-check-sub">{r.cell.sub}</span>
                <span className="lin-check-state" data-wash={r.wash ?? undefined}>
                  {r.cell.state}
                </span>
              </button>
              {actions(r)}
            </li>
          ))}
        </ul>
      </section>

      <div className="lin-approve" data-status={bar.status} data-testid="approve-bar">
        <p className="lin-approve-status">
          <span className="lin-dot" data-wash={bar.status === 'blocked' ? 'error' : 'success'} aria-hidden="true" />
          <span data-testid="approve-status" title={bar.why || undefined}>
            {bar.text}
          </span>
        </p>
        {/* blocked: the release cell's own state disables it, so the reason field waits until there is something to sign */}
        {bar.status === 'blocked' && (
          <button type="button" className="btn btn-primary lin-approve-btn" disabled data-testid="action-Approve">
            {bar.label}
          </button>
        )}
        {bar.status === 'ready' && bar.action && <ActionRow key={`${s.case_id}-approve`} a={bar.action} state={s} onAction={onAction} label={bar.label} className="lin-act lin-approve-act" />}
      </div>
    </article>
  )
}
