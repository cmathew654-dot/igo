import type { CaseId } from '../types'
import { usd } from '../format'
import { Fragment } from 'react'
import { fmtMultiple, tokenParts, type ConveyorBlock, type Telemetry } from './model'
import './desk.css'

const MIN_PX = 124
const MAX_PX = 172
const LO = Math.log(50_000)
const HI = Math.log(2_000_000)
const sizeOf = (amount: number) => {
  const t = Math.min(1, Math.max(0, (Math.log(amount) - LO) / (HI - LO)))
  return Math.round(MIN_PX + t * (MAX_PX - MIN_PX))
}

const TONE_WORD = { danger: 'Hold', warn: 'Review', ok: 'Clear' } as const

function Block({ b, onSelect }: { b: ConveyorBlock; onSelect: (id: CaseId) => void }) {
  const px = sizeOf(b.amount_usd)
  return (
    <button
      type="button"
      className="desk-block"
      data-testid={`conveyor-block-${b.case_id}`}
      data-side={b.side}
      data-tone={b.tone}
      aria-pressed={b.active}
      style={{ width: px, minHeight: px }}
      onClick={() => onSelect(b.case_id)} // a native button: Enter and Space both click
    >
      <span className="desk-block-top">
        <span className="desk-block-idx">{String(b.index).padStart(2, '0')}</span>
        <span className="desk-block-tone">{TONE_WORD[b.tone]}</span>
      </span>
      <span className="desk-block-usd">{usd(b.amount_usd)}</span>
      {b.multiple !== null && <span className="desk-block-mult">{fmtMultiple(b.multiple)} median</span>}
      <span className="desk-block-desk">{tokenParts(b.desk).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)}</span>
      <span className="desk-block-title">{b.title}</span>
    </button>
  )
}

export function Conveyor(props: { blocks: ConveyorBlock[]; telemetry: Telemetry; onSelect: (id: CaseId) => void }) {
  const pending = props.blocks.filter((b) => b.side === 'pending')
  const cleared = props.blocks.filter((b) => b.side === 'cleared')
  const t = props.telemetry
  return (
    <section className="desk-conveyor" aria-label="Case conveyor">
      <div className="desk-belt">
        <div className="desk-lane desk-lane-pending" aria-label={`Pending, ${pending.length}`}>
          <span className="desk-lane-label">Pending · {pending.length}</span>
          <div className="desk-lane-row">
            {pending.map((b) => <Block key={b.case_id} b={b} onSelect={props.onSelect} />)}
          </div>
        </div>
        <div className="desk-cutoff" aria-hidden="true" />
        <div className="desk-lane desk-lane-cleared" aria-label={`Cleared, ${cleared.length}`}>
          <span className="desk-lane-label">Cleared · {cleared.length}</span>
          <div className="desk-lane-row">
            {cleared.length ? cleared.map((b) => <Block key={b.case_id} b={b} onSelect={props.onSelect} />) : <span className="desk-lane-empty">None released</span>}
          </div>
        </div>
      </div>
      <dl className="desk-telemetry" data-testid="telemetry">
        <div>
          <dt>Blocking gates</dt>
          <dd data-tone={t.blocking_gates ? 'danger' : 'ok'}>{t.blocking_gates}</dd>
        </div>
        <div>
          <dt>Rolling 5 bd aggregate</dt>
          <dd>{usd(t.rolling_5bd_aggregate_usd)}</dd>
        </div>
        <div>
          <dt>Identity signal</dt>
          <dd className="desk-mono" data-tone={t.signal_status === 'TIMEOUT' || t.signal_status === 'UNAVAILABLE' ? 'danger' : undefined}>
            {t.signal_status}
            {t.latency_ms !== null && ` · ${t.latency_ms} ms`}
          </dd>
        </div>
        <div>
          <dt>Next binding deadline</dt>
          <dd>{t.next_deadline}</dd>
        </div>
        <div>
          <dt>Ledger chain</dt>
          <dd className="desk-mono" data-tone={t.chain_valid ? 'ok' : 'danger'}>
            {t.chain_valid ? 'VALID' : `BROKEN${t.broken_seq !== null ? ` @ seq ${t.broken_seq}` : ''}`}
          </dd>
        </div>
      </dl>
    </section>
  )
}
