import type { ReactNode } from 'react'

export function Segmented<T extends string>(props: {
  name: string
  legend: string
  value: T
  options: Array<{ value: T; label: ReactNode; title?: string }>
  onChange: (v: T) => void
  testid: (v: T) => string
  className?: string
}) {
  return (
    <fieldset className={`seg ${props.className ?? ''}`}>
      <legend className="seg-legend">{props.legend}</legend>
      <div className="seg-track">
        {props.options.map((o) => (
          <label key={o.value} className="seg-opt" data-testid={props.testid(o.value)} title={o.title}>
            <input type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Section(props: { id: string; title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`sec ${props.className ?? ''}`} aria-labelledby={`${props.id}-h`}>
      <header className="sec-head">
        <h2 id={`${props.id}-h`}>{props.title}</h2>
        {props.meta && <div className="sec-meta">{props.meta}</div>}
      </header>
      {props.children}
    </section>
  )
}

export type Tone = 'ok' | 'hold' | 'warn' | 'muted' | 'ink'

export const Dot = ({ tone }: { tone: Tone }) => <span className={`dot dot-${tone}`} aria-hidden="true" />

/** Check mark that draws its stroke when `on` flips true. */
export const Check = ({ on }: { on: boolean }) => (
  <svg className="check" data-on={on} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <rect x="0.5" y="0.5" width="15" height="15" rx="2" />
    <path d="M4 8.4 6.8 11 12 5.2" pathLength="1" />
  </svg>
)

export const SimBadge = ({ children }: { children: ReactNode }) => <span className="sim-badge">{children}</span>
