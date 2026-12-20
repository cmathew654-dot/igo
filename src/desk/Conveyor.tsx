import type { CaseId } from '../types'
import { usd } from '../format'
import { Fragment, type CSSProperties } from 'react'
import { aggregateLabel, DESK_LABEL, fmtMultiple, type ConveyorBlock, type Telemetry } from './model'
import './desk.css'
import './conveyor.css'

// width encodes the amount; height stays content-driven so the belt stays short
const MIN_PX = 116
const MAX_PX = 164
const LO = Math.log(50_000)
const HI = Math.log(2_000_000)
const sizeOf = (amount: number) => {
  const t = Math.min(1, Math.max(0, (Math.log(amount) - LO) / (HI - LO)))
  return Math.round(MIN_PX + t * (MAX_PX - MIN_PX))
}

function Block({ b, onSelect }: { b: ConveyorBlock; onSelect: (id: CaseId) => void }) {
  const px = sizeOf(b.amount_usd)
  const fill = b.gates_total ? b.gates_cleared / b.gates_total : 1
  return (
    <button
      type="button"
      className="desk-block"
      data-testid={`conveyor-block-${b.case_id}`}
      data-side={b.side}
      data-tone={b.tone}
      aria-pressed={b.active}
      aria-label={`Case ${b.index}: ${b.title}, ${usd(b.amount_usd)}, ${DESK_LABEL[b.desk]}, ${b.gates_cleared} of ${b.gates_total} gates cleared`}
      style={{ width: px, minHeight: Math.round(px * 0.6), '--fill': fill } as CSSProperties}
      onClick={() => onSelect(b.case_id)} // a native button: Enter and Space both click
    >
      <span className="desk-block-fill" aria-hidden="true" />
      <span className="desk-block-top">
        <span className="desk-block-idx">{String(b.index).padStart(2, '0')}</span>
        <span className="desk-block-tone">{b.bucket}</span>
      </span>
      <span className="desk-block-usd">{usd(b.amount_usd)}</span>
      {b.multiple !== null && <span className="desk-block-mult">{fmtMultiple(b.multiple)} median</span>}
      <span className="desk-block-desk">{DESK_LABEL[b.desk]}</span>
      <span className="desk-block-title">{b.title}</span>
      <span className="desk-block-gates">
        gates {b.gates_cleared}/{b.gates_total}
      </span>
    </button>
  )
}

/** The structuring view's prior cross-account transfers as small blocks queued behind their case. Display only. */
function Splits({ b }: { b: ConveyorBlock }) {
  const s = b.splits!
  return (
    <span className="desk-splits" aria-label={`${s.count} prior transfers across ${s.account_count} accounts totaling ${usd(s.aggregate_usd)} in ${s.window_bd} business days`}>
      {s.transfers.map((tr, i) => (
        <span key={`${tr.account}-${i}`} className="desk-split-block" data-flagged={s.flagged} style={{ height: 42 + i * 6 }}>
          <span>{usd(tr.amount_usd)}</span>
          <span className="desk-split-n">
            {tr.rail} · {tr.days_ago}d
          </span>
        </span>
      ))}
    </span>
  )
}

export function Conveyor(props: { blocks: ConveyorBlock[]; telemetry: Telemetry; head: string | null; onSelect: (id: CaseId) => void }) {
  const pending = props.blocks.filter((b) => b.side === 'pending')
  const cleared = props.blocks.filter((b) => b.side === 'cleared')
  const t = props.telemetry
  const agg = aggregateLabel(t)
  return (
    <section className="desk-conveyor" aria-label="Case conveyor">
      <div className="desk-belt">
        <div className="desk-lane desk-lane-pending" aria-label={`Pending, ${pending.length}`}>
          <span className="desk-lane-label">Pending · {pending.length}</span>
          <div className="desk-lane-row">
            {pending.map((b) => (
              <Fragment key={b.case_id}>
                {b.splits && <Splits b={b} />}
                <Block b={b} onSelect={props.onSelect} />
              </Fragment>
            ))}
          </div>
        </div>
        <div className="desk-cutoff" aria-hidden="true">
          <span>Release cutoff</span>
        </div>
        <div className="desk-lane desk-lane-cleared" aria-label={`Cleared, ${cleared.length}`}>
          <span className="desk-lane-label">Cleared · {cleared.length}</span>
          <div className="desk-lane-row">
            {cleared.map((b) => <Block key={b.case_id} b={b} onSelect={props.onSelect} />)}
          </div>
        </div>
      </div>
      <dl className="desk-telemetry" data-testid="telemetry">
        <div>
          <dt>Blocking gates</dt>
          <dd className="desk-tm-num" data-tone={t.blocking_gates ? 'danger' : 'ok'}>
            <span className="desk-tm-dot" aria-hidden="true" />
            {t.blocking_gates}
          </dd>
        </div>
        <div>
          <dt>Rolling 5 bd aggregate</dt>
          <dd className="desk-tm-agg" data-testid="telemetry-rolling" data-tone={t.rolling_5bd_aggregate_usd >= 50_000 ? 'warn' : undefined}>
            <span className="desk-tm-dot" aria-hidden="true" />
            <span className="desk-tm-num">{agg.prior}</span>
            {agg.sim && <span className="desk-tm-sim"> {agg.sim}</span>}
            <span className="desk-tm-unit"> · {agg.req}</span>
          </dd>
        </div>
        <div>
          <dt>Identity check</dt>
          <dd data-tone={t.signal_status === 'TIMEOUT' || t.signal_status === 'UNAVAILABLE' || t.signal_risk === 'HIGH' ? 'danger' : t.signal_status === 'PENDING' || t.signal_risk === 'MEDIUM' ? 'warn' : 'ok'}>
            <span className="desk-tm-dot" aria-hidden="true" />
            <span className="desk-tm-num">
              {t.signal_status === 'TIMEOUT' || t.signal_status === 'UNAVAILABLE'
                ? 'Offline'
                : t.signal_status === 'PENDING'
                  ? 'Checking…'
                  : `${t.signal_risk === 'HIGH' ? 'High risk' : t.signal_risk === 'LOW' ? 'Low risk' : `${t.signal_risk} risk`}`}
            </span>
          </dd>
        </div>
        <div className="desk-tm-wide">
          <dt>Next binding deadline</dt>
          <dd data-tone={t.next_deadline === 'None' ? undefined : 'danger'}>
            <span className="desk-tm-dot" aria-hidden="true" />
            <span className="desk-tm-text">{t.next_deadline}</span>
          </dd>
        </div>
        <div>
          <dt>Ledger chain</dt>
          <dd data-tone={t.chain_valid ? 'ok' : 'danger'}>
            <span className="desk-tm-dot" aria-hidden="true" />
            <span className="desk-tm-num">{t.chain_valid ? 'VALID' : `BROKEN${t.broken_seq !== null ? ` @ seq ${t.broken_seq}` : ''}`}</span>
            {t.chain_valid && props.head && <span className="desk-tm-unit desk-mono">{props.head.slice(0, 8)}</span>}
          </dd>
        </div>
      </dl>
    </section>
  )
}
