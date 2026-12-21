import { usd } from '../../format'
import type { CaseFixture, CaseState } from '../../types'
import { structuringAggregate, trailingMultiple } from '../../rules/engine'

export interface OutlierScatterProps {
  f: CaseFixture
  s: CaseState
}

/**
 * Zero-fabrication disbursement comparison built strictly from real fixture figures.
 * Replaces the earlier seeded random 23-dot cloud so every bar maps to an actual record.
 */
export default function OutlierScatter({ f, s }: OutlierScatterProps) {
  const median = f.event.trailing_12mo_median_disbursement_usd
  const agg = structuringAggregate(f, s)
  const mult = trailingMultiple(f)
  const rows: Array<{ id: string; label: string; sub: string; amount: number; tone: 'muted' | 'warn' | 'danger' | 'ok' }> = []

  if (median !== null) {
    rows.push({ id: 'median', label: '12-mo median', sub: 'Historical typical single disbursement', amount: median, tone: 'ok' })
  }
  if (agg) {
    rows.push({
      id: 'threshold',
      label: 'Single-transfer callback rule',
      sub: 'Firm per-ticket threshold (each prior transfer stayed under)',
      amount: agg.threshold_usd,
      tone: 'warn',
    })
    agg.transfers.forEach((tr, i) => {
      rows.push({
        id: `prior-${i}`,
        label: tr.account,
        sub: `${tr.rail} · ${tr.days_ago}d ago · ${tr.payee}`,
        amount: tr.amount_usd,
        tone: 'warn',
      })
    })
  }
  rows.push({
    id: 'active',
    label: `${f.id} requested today`,
    sub: mult ? `${Number(mult.toFixed(1))}× trailing 12-mo median · ${f.event.counterparty}` : f.event.counterparty,
    amount: f.event.amount_usd,
    tone: s.released ? 'ok' : s.signal?.risk_band === 'HIGH' ? 'danger' : 'warn',
  })
  if (agg) {
    rows.push({
      id: 'household',
      label: '5-bd household total',
      sub: `${agg.count} prior transfers + today across ${agg.account_count} accounts`,
      amount: agg.aggregate_usd + f.event.amount_usd,
      tone: 'danger',
    })
  }

  const max = Math.max(...rows.map((r) => r.amount), 1)
  return (
    <div className="lin-cmp" data-testid="outlier-scatter" role="region" aria-label="Disbursement comparison">
      {rows.map((r) => (
        <div key={r.id} className="lin-cmp-row" data-tone={r.tone}>
          <div className="lin-cmp-meta">
            <span className="lin-cmp-label">{r.label}</span>
            <span className="lin-cmp-amt lin-num">{usd(r.amount)}</span>
          </div>
          <div className="lin-cmp-track" aria-hidden="true">
            <span className="lin-cmp-fill" style={{ width: `${Math.max(2, (r.amount / max) * 100)}%` }} />
          </div>
          <p className="lin-cmp-sub">{r.sub}</p>
        </div>
      ))}
    </div>
  )
}
