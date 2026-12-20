import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { AdapterMode } from '../types'
import type { FlowFilter } from './flow/types'
import { Segmented } from '../ui/controls'
import { ADAPTER_MODES } from '../ui/labels'

export const MAX_SCRUB_BD = 58
// statutory milestones in business days from the hold: notice, initial hold, +10, CA outer bound, +30
const MILESTONES = [2, 15, 25, 30, 55]

/** Floating card over the flow canvas: statutory clock, signal adapter, link filter. */
export function FlowControls(props: {
  day: number
  placedBd: number | null // ticks sit at nominal positions (muted) until a hold is placed
  bindingBd: number | null
  dateOf: (bd: number) => string
  onScrub: (bd: number) => void
  mode: AdapterMode
  onMode: (m: AdapterMode) => void
  filter: FlowFilter
  onFilter: (f: FlowFilter) => void
  onInset: (px: number) => void // canvas px the card covers: its bottom edge + 8 when floating, 0 as a strip
}) {
  const date = props.dateOf(props.day)
  const ref = useRef<HTMLDivElement>(null)
  const { onInset } = props
  useLayoutEffect(() => {
    const el = ref.current!
    // the card floats (absolute) from 640 px up and is a strip above the canvas below that
    const measure = () => onInset(getComputedStyle(el).position === 'absolute' ? el.offsetTop + el.offsetHeight + 8 : 0)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [onInset])
  return (
    <div ref={ref} className="desk-card" data-testid="flow-controls">
      <div className="desk-card-clock">
        <label htmlFor="scrubber" className="desk-card-k">
          Preview date (demo)
        </label>
        <span className="desk-card-day">
          <span data-testid="sim-day">Day {props.day}</span> · {date}
        </span>
        <div className="desk-scrub" style={{ '--p': props.day / MAX_SCRUB_BD } as CSSProperties}>
          <input
            id="scrubber"
            type="range"
            min={0}
            max={MAX_SCRUB_BD}
            step={1}
            value={props.day}
            data-testid="scrubber"
            aria-valuetext={`Day ${props.day}, ${date}`}
            onChange={(e) => props.onScrub(Number(e.target.value))}
          />
          <div className="desk-ticks" aria-hidden="true" data-armed={props.placedBd !== null}>
            {MILESTONES.map((n) => {
              const bd = (props.placedBd ?? 0) + n
              return bd <= MAX_SCRUB_BD ? (
                <span key={n} className="desk-tick" data-past={props.day >= bd} style={{ '--x': bd / MAX_SCRUB_BD } as CSSProperties}>
                  T+{n}
                </span>
              ) : null
            })}
            {props.bindingBd !== null && props.bindingBd <= MAX_SCRUB_BD && (
              <span className="desk-bind" style={{ '--x': props.bindingBd / MAX_SCRUB_BD } as CSSProperties} title={`Binding expiry Day ${props.bindingBd}`} />
            )}
          </div>
        </div>
        {props.bindingBd !== null && (
          <span className="desk-bind-note" data-testid="binding-deadline">
            Binds Day {props.bindingBd} · {props.dateOf(props.bindingBd)}
          </span>
        )}
      </div>
      <Segmented name="adapter" legend="Signal adapter" value={props.mode} options={ADAPTER_MODES} onChange={props.onMode} testid={(m) => `adapter-${m}`} />
      <Segmented<FlowFilter>
        name="flow-filter"
        legend="Links"
        value={props.filter}
        options={[
          { value: 'all', label: 'All Links' },
          { value: 'anomalies', label: 'Anomalies Only' },
        ]}
        onChange={props.onFilter}
        testid={(f) => `filter-${f}`}
      />
    </div>
  )
}
