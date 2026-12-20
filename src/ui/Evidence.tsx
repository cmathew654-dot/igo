import { formatIsoPT, usd } from '../format'
import { structuringAggregate, trailingMultiple } from '../rules/engine'
import { Dot, Section } from './controls'
import type { Dispatch, View } from './view'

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
              Test cross-account structuring ({f.structuring.transfers.length} transfers across{' '}
              {new Set(f.structuring.transfers.map((t) => t.account)).size} accounts in {f.structuring.window_bd} business days)
            </span>
          </label>
          <div className="agg" data-testid="rolling-aggregate">
            <span className="muted">Prior {f.structuring.window_bd}-bd household total</span>
            <strong>{agg ? usd(agg.aggregate_usd) : '—'}</strong>
          </div>
          {agg && (
            <ul className="struct-legs" aria-label="Simulated prior transfers">
              {agg.transfers.map((t) => (
                <li key={`${t.account}-${t.days_ago}`}>
                  <span>{t.account}</span>
                  <span className="muted">{t.rail} · {t.days_ago}d ago · {t.payee}</span>
                  <strong>{usd(t.amount_usd)}</strong>
                </li>
              ))}
            </ul>
          )}
          {agg?.flagged && (
            <p className="flag-line">
              <Dot tone="warn" /> Pattern flagged: every transfer stayed under the {usd(agg.threshold_usd)} single-transfer callback threshold, but {agg.count} across {agg.account_count} accounts total{' '}
              {usd(agg.aggregate_usd)} ({usd(agg.aggregate_usd + f.event.amount_usd)} including today&apos;s {usd(f.event.amount_usd)} wire).
            </p>
          )}
        </div>
      )}
    </Section>
  )
}
