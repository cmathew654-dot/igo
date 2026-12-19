import { formatDateInt, formatIsoPT, usd } from '../format'
import { CALENDAR_LABEL, toDateInt } from '../rules/calendar'
import { STATUTES } from '../rules/statutes'
import { structuringAggregate, trailingMultiple } from '../rules/engine'
import { Dot, Section } from './controls'
import { CASE_CLASS_LABEL } from './labels'
import type { Dispatch, View } from './view'

export function CaseHeader({ v }: { v: View }) {
  const { f } = v
  const c = f.client
  return (
    <section className="case-head" aria-labelledby="case-title">
      <h2 id="case-title" className="case-title">
        {c.display_name}
      </h2>
      <p className="case-sub">
        Case {String(f.index).padStart(2, '0')} · {f.title}
      </p>
      <dl className="facts">
        <div>
          <dt>{c.ages.length > 1 ? 'Ages' : 'Age'}</dt>
          <dd>{c.ages.join(' / ')}</dd>
        </div>
        <div>
          <dt>Household AUM</dt>
          <dd>{usd(c.household_aum_usd)}</dd>
        </div>
        <div>
          <dt>Profile</dt>
          <dd>{c.profile_note}</dd>
        </div>
        <div>
          <dt>Case class</dt>
          <dd data-testid="case-class">{CASE_CLASS_LABEL[v.cls]}</dd>
        </div>
      </dl>
      <p className="day0" data-testid="day0-note">
        {v.day0.note} <span className="muted">{CALENDAR_LABEL}.</span>
      </p>
    </section>
  )
}

export function EventDelta({ v, dispatch }: { v: View; dispatch: Dispatch }) {
  const { f, s } = v
  const multiple = trailingMultiple(f)
  const agg = structuringAggregate(f, s)
  const entityAge = f.signal_request.counterparty_entity_age_days
  return (
    <Section id="delta" title="Event delta" meta={<span>{formatIsoPT(f.event.requested_at_utc)}</span>}>
      <dl className="metrics">
        <div>
          <dt>Requested</dt>
          <dd className="metric-big">{usd(f.event.amount_usd)}</dd>
          <p className="muted">to {f.event.counterparty}</p>
        </div>
        <div>
          <dt>Trailing 12-mo median</dt>
          <dd className="metric-big">{multiple ? `${multiple.toFixed(1)}×` : '—'}</dd>
          <p className="muted">{f.event.trailing_12mo_median_disbursement_usd ? `of ${usd(f.event.trailing_12mo_median_disbursement_usd)}` : 'No disbursement history'}</p>
        </div>
        <div>
          <dt>Counterparty entity age</dt>
          <dd className="metric-big">{entityAge === null ? '—' : `${entityAge} days`}</dd>
          <p className="muted">{f.event.counterparty_detail}</p>
        </div>
      </dl>

      <table className="delta">
        <caption className="sr-only">Account fields before and as requested</caption>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Before</th>
            <th scope="col">Requested</th>
            <th scope="col" className="num">Changed</th>
          </tr>
        </thead>
        <tbody>
          {f.delta.map((d) => (
            <tr key={d.field} data-changed={d.changed} data-severity={d.severity}>
              <th scope="row">{d.field}</th>
              <td className="muted" data-label="Before">{d.before}</td>
              <td className="req" data-label="Requested">
                {d.changed && <Dot tone={d.severity === 'HOLD' ? 'hold' : d.severity === 'WARN' ? 'warn' : 'muted'} />}
                {d.requested}
              </td>
              <td className="num">{d.changed ? (d.changed_hours_ago !== null ? `${d.changed_hours_ago} h ago` : 'This request') : 'No change'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {f.structuring && (
        <div className="structuring" data-flagged={agg?.flagged ?? false}>
          <label className="switch" data-testid="structuring-toggle">
            <input type="checkbox" checked={s.structuring_on} onChange={(e) => dispatch({ type: 'TOGGLE_STRUCTURING', on: e.target.checked })} />
            <span>
              Simulate {f.structuring.split_count} × {usd(f.structuring.split_amount_usd)} split wires
            </span>
          </label>
          <div className="agg" data-testid="rolling-aggregate">
            <span className="muted">Rolling {f.structuring.window_bd}-bd aggregate</span>
            <strong>{agg ? usd(agg.aggregate_usd) : '—'}</strong>
          </div>
          {agg?.flagged && (
            <p className="flag-line">
              <Dot tone="warn" /> Pattern flagged: each wire sits under the {usd(agg.threshold_usd)} callback threshold, but {agg.count} in {agg.window_bd} business days total{' '}
              {usd(agg.aggregate_usd)}.
            </p>
          )}
        </div>
      )}
    </Section>
  )
}

export function FlagsNotes({ v }: { v: View }) {
  const { f } = v
  return (
    <Section id="flags" title="Red flags and CRM notes">
      <div className="two-col">
        <ul className="flags">
          {f.red_flags.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <div className="notes">
          {f.crm_notes.length === 0 && <p className="muted">No CRM notes on this request.</p>}
          {f.crm_notes.map((n) => (
            <figure key={n.at_utc} className="note">
              <blockquote>{n.text}</blockquote>
              <figcaption className="muted">CRM · {formatIsoPT(n.at_utc)}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </Section>
  )
}

export function RuleBreakdown({ v }: { v: View }) {
  const applies = v.determinations.filter((d) => d.applies)
  const out = v.determinations.filter((d) => !d.applies)
  const row = (d: (typeof v.determinations)[number]) => {
    const r = STATUTES[d.rule_id]
    return (
      <li key={d.rule_id} className="rule" data-applies={d.applies} data-testid={`rule-${d.rule_id}`}>
        <div className="rule-top">
          <Dot tone={d.applies ? 'ink' : 'muted'} />
          <span className="rule-cite">{r.citation}</span>
          <span className="rule-title">{r.title}</span>
        </div>
        <p className="rule-reason">{d.reason}</p>
        <p className="rule-meta">
          Version {r.version} · effective {formatDateInt(toDateInt(r.effective_date))}
          {r.source_url ? (
            <>
              {' · '}
              <a href={r.source_url} target="_blank" rel="noopener noreferrer">
                Primary source
              </a>
            </>
          ) : (
            ' · Synthetic firm procedure'
          )}
        </p>
      </li>
    )
  }
  return (
    <Section id="rules" title="Rule-trigger breakdown" meta={<span>{applies.length} apply · {out.length} ruled out</span>}>
      <div className="two-col rules">
        <div>
          <h3 className="sub">Applies</h3>
          <ul className="rule-list">{applies.map(row)}</ul>
        </div>
        <div>
          <h3 className="sub">Ruled out</h3>
          <ul className="rule-list">{out.map(row)}</ul>
        </div>
      </div>
    </Section>
  )
}
