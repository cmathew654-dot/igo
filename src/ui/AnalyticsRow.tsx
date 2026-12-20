import type { CSSProperties } from 'react'
import type { CaseFixture, CaseId, CaseState } from '../types'
import {
  ADAPTER_SLOTS,
  adapterReadout,
  adapterTicks,
  fmtMultiple,
  gateBucket,
  outflowBars,
  sliceTree,
  usdCompact,
  type ConveyorBlock,
  type GateBucket,
  type SliceNode,
} from '../desk/model'

const BUCKETS: GateBucket[] = ['HOLD', 'REVIEW', 'CLEAR', 'EXPIRED']

function Outflow({ f, s }: { f: CaseFixture; s: CaseState }) {
  const o = outflowBars(f, s)
  const median = o.bars[0]
  return (
    <article className="ax-panel" data-testid="ax-outflow">
      <header className="ax-head">
        <h3>Outflow vs baseline</h3>
        <span className="ax-meta">{o.multiple ? <b className="ax-mult">{fmtMultiple(o.multiple)} median</b> : 'no trailing median'}</span>
      </header>
      <ul className="ax-bars" style={{ '--med': median.frac } as CSSProperties} data-median={median.usd !== null || undefined}>
        {o.bars.map((b) => (
          <li key={b.id} data-testid={`ax-bar-${b.id}`} data-id={b.id} data-sim={b.sim || undefined}>
            <span className="ax-bar-label">{b.label}</span>
            <span className="ax-bar-track">
              <span className="ax-bar-fill" style={{ width: `${b.frac * 100}%` }} />
            </span>
            <span className="ax-bar-val">
              {b.usd === null ? 'none' : usdCompact(b.usd)}
              {b.id === 'request' && o.multiple !== null && <span className="ax-bar-x"> {fmtMultiple(o.multiple)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="ax-foot">
        {o.splits ? (
          <span className="ax-sim">
            {o.splits.count} transfers across {o.splits.account_count} accounts ({usdCompact(o.splits.aggregate_usd)}) in {o.splits.window_bd} bd, each under {usdCompact(o.splits.threshold_usd)}
          </span>
        ) : (
          <span>Linear scale · 0 to {usdCompact(Math.max(...o.bars.map((b) => b.usd ?? 0)))}</span>
        )}
      </p>
    </article>
  )
}

function TreeNode({ n, total, onSelect }: { n: SliceNode<ConveyorBlock>; total: number; onSelect: (id: CaseId) => void }) {
  const flex = `${n.weight} 1 0`
  if (!('leaf' in n))
    return (
      <div className="ax-slice" data-dir={n.dir} style={{ flex }}>
        {n.kids.map((k, i) => <TreeNode key={i} n={k} total={total} onSelect={onSelect} />)}
      </div>
    )
  const b = n.leaf
  const bucket = gateBucket(b.desk)
  const pct = Math.round((b.amount_usd / total) * 100)
  return (
    <button
      type="button"
      className="ax-tile"
      style={{ flex }}
      data-bucket={bucket}
      data-testid={`ax-tile-${b.case_id}`}
      aria-pressed={b.active}
      aria-label={`Case ${b.index}: ${usdCompact(b.amount_usd)}, ${pct}% of queue dollars, ${bucket}`}
      onClick={() => onSelect(b.case_id)}
    >
      <span className="ax-tile-top">
        <span>{String(b.index).padStart(2, '0')}</span>
        <span>{pct}%</span>
      </span>
      <span className="ax-tile-usd">{usdCompact(b.amount_usd)}</span>
      <span className="ax-tile-bucket">{bucket}</span>
    </button>
  )
}

function Treemap({ blocks, onSelect }: { blocks: ConveyorBlock[]; onSelect: (id: CaseId) => void }) {
  const total = blocks.reduce((a, b) => a + b.amount_usd, 0)
  const count = (k: GateBucket) => blocks.filter((b) => gateBucket(b.desk) === k).length
  return (
    <article className="ax-panel" data-testid="ax-treemap">
      <header className="ax-head">
        <h3>Queue risk · {usdCompact(total)}</h3>
        <ul className="ax-legend" aria-label="Cases by gate state">
          {BUCKETS.map((k) => (
            <li key={k} data-bucket={k}>
              {k} <b>{count(k)}</b>
            </li>
          ))}
        </ul>
      </header>
      <div className="ax-tree">
        <TreeNode n={sliceTree(blocks, (b) => b.amount_usd)} total={total} onSelect={onSelect} />
      </div>
      {/* shortcut: tiles floor at 64 x 44 px so the smallest case stays clickable; the printed % is always the true share */}
      <p className="ax-foot">Area ∝ $ · 64×44 px tile floor · % is the true share</p>
    </article>
  )
}

/** The 24-tick adapter health strip; the linear Signals tab mounts it on its own. */
export function Adapter({ s }: { s: CaseState }) {
  const ticks = adapterTicks(s.adapter_mode)
  const ok = ticks.filter((t) => t === 'OK').length
  const offline = s.adapter_mode === 'OFFLINE'
  return (
    <article className="ax-panel" data-testid="ax-adapter">
      <header className="ax-head">
        <h3>Identity service uptime</h3>
        <span className="ax-meta">last {ADAPTER_SLOTS} checks</span>
      </header>
      <p className="ax-uptime" data-tone={offline ? 'warn' : 'ok'}>
        <b>
          {ok}/{ADAPTER_SLOTS}
        </b>{' '}
        OK
        {offline && <span className="ax-timeouts"> · {ADAPTER_SLOTS - ok} TIMEOUT</span>}
      </p>
      <div className="ax-ticks">
        {ticks.map((t, i) => (
          <span key={i} role="img" className="ax-tick" data-status={t} aria-label={`Check ${i + 1} of ${ADAPTER_SLOTS}: ${t}`} />
        ))}
      </div>
      <p className="ax-tick-axis" aria-hidden="true">
        <span>oldest</span>
        <span>now</span>
      </p>
      <p className="ax-readout" data-testid="ax-adapter-readout" data-tone={offline ? 'warn' : undefined}>
        {adapterReadout(s.adapter_mode, s.signal)}
      </p>
    </article>
  )
}

/** Three slim read-outs between the middle split and the dock. Render only: every number comes from desk/model. */
export function AnalyticsRow(props: { f: CaseFixture; s: CaseState; blocks: ConveyorBlock[]; onSelect: (id: CaseId) => void }) {
  return (
    <section className="ax-row" aria-label="Analytics" data-testid="analytics-row">
      <Outflow f={props.f} s={props.s} />
      <Treemap blocks={props.blocks} onSelect={props.onSelect} />
      <Adapter s={props.s} />
    </section>
  )
}
