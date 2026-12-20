import { useEffect, useRef, useState } from 'react'
import * as Plot from '@observablehq/plot'
import type { CaseFixture, CaseState } from '../../types'
import { usd } from '../../format'
import { ADAPTER_MODES } from '../labels'
import { scatterData, usdShort, type ScatterPoint } from './scatter'

// Fixed axes for every case, so switching cases never rescales: $2.5K..$2.5M on a log y (the $185K wire would
// flatten a $10K baseline into one smear on a linear scale), 365 days ago on the left, today on the right.
const Y_DOMAIN = [2_500, 2_500_000]
const Y_TICKS = [5e3, 1e4, 5e4, 1e5, 5e5, 1e6]
const X_TICKS = [360, 270, 180, 90, 0]

type Tokens = Record<'bg' | 'shade' | 'border' | 'ink' | 'ink2' | 'muted' | 'sans', string>
const readTokens = (el: HTMLElement): Tokens => {
  const cs = getComputedStyle(el)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  return { bg: v('--bg-base'), shade: v('--bg-shade'), border: v('--border-thin'), ink: v('--ink'), ink2: v('--ink-2'), muted: v('--ink-muted'), sans: v('--sans') }
}

const ago = (p: ScatterPoint) => (p.daysAgo === 1 ? '1 day ago' : `${p.daysAgo} days ago`)

function chart(f: CaseFixture, s: CaseState, width: number, height: number, t: Tokens) {
  const d = scatterData(f, s)
  const narrow = width < 520
  const tip = { fill: t.shade, stroke: t.border, fontVariant: 'tabular-nums', fontSize: 12, lineHeight: 1.35, textPadding: 10, pathFilter: 'drop-shadow(0 8px 16px rgb(0 0 0 / 0.55))' }
  const mode = ADAPTER_MODES.find((m) => m.value === s.adapter_mode)!.label
  const m = { top: 24, right: narrow ? 12 : 20, bottom: 32, left: narrow ? 44 : 52 }
  const halo = { stroke: t.bg, strokeWidth: 4, paintOrder: 'stroke' } // labels stay legible over gridlines and dots
  return Plot.plot({
    width,
    height,
    marginTop: m.top,
    marginRight: m.right,
    marginBottom: m.bottom,
    marginLeft: m.left,
    style: { background: 'transparent', color: t.ink2, fontFamily: t.sans, fontSize: '12px', overflow: 'visible' },
    x: { domain: [365, 0], insetRight: 8 },
    y: { type: 'log', domain: Y_DOMAIN },
    marks: [
      Plot.gridY(Y_TICKS, { stroke: t.border, strokeOpacity: 1 }),
      Plot.gridX(X_TICKS, { stroke: t.border, strokeOpacity: 1 }),
      Plot.axisY(Y_TICKS, { color: t.muted, tickSize: 0, tickPadding: 8, tickFormat: usdShort, label: 'Amount', labelArrow: 'none', labelAnchor: 'top', labelOffset: narrow ? 40 : 48 }),
      Plot.axisX(X_TICKS, {
        color: t.muted,
        tickSize: 0,
        tickPadding: 10,
        tickFormat: (n: number) => (n === 0 ? 'Today' : n === 360 ? (narrow ? '360d ago' : '360 days ago') : `${n}d`),
        label: null,
      }),
      d.medianUsd === null
        ? null
        : Plot.ruleY([d.medianUsd], { stroke: '#27a644', strokeDasharray: '4,3', ariaDescription: 'median' }),
      d.thresholdUsd === null
        ? null
        : Plot.ruleY([d.thresholdUsd], { stroke: '#f0bf00', strokeOpacity: 0.65, strokeDasharray: '3,3', ariaDescription: 'threshold' }),
      Plot.dot(d.baseline, {
        x: 'daysAgo',
        y: 'usd',
        r: 4,
        stroke: '#6e7787',
        fill: 'transparent',
        ariaDescription: 'baseline',
        title: (p: ScatterPoint) => `Sample 12-mo history\n${usd(p.usd)} · ${ago(p)}`,
        tip,
      }),
      Plot.dot(d.splits, {
        x: 'daysAgo',
        y: 'usd',
        r: 5,
        stroke: '#f0bf00',
        fill: '#f0bf0026',
        ariaDescription: 'split',
        title: (p: ScatterPoint) =>
          `${p.account ?? 'Other account'} · ${p.rail ?? 'Wire'}\n${usd(p.usd)} · ${ago(p)}${p.payee ? `\nTo: ${p.payee}` : ''}`,
        tip,
      }),
      Plot.dot([d.active], {
        x: 'daysAgo',
        y: 'usd',
        r: 7,
        fill: d.activeFill,
        stroke: '#f0f2f5',
        strokeWidth: 1.5,
        ariaDescription: 'active',
        title: () => `${f.id} request · ${usd(d.active.usd)}\nToday · signal ${mode}`,
        tip,
      }),
      // labels after the dots, so their halo knocks out any dot underneath
      d.medianUsd === null
        ? null
        : Plot.text([d.medianUsd], { y: (v: number) => v, frameAnchor: 'left', dx: 6, dy: -10, textAnchor: 'start', fill: t.ink2, ...halo, text: (v: number) => `12-mo median ${usdShort(v)}` }),
      d.thresholdUsd === null
        ? null
        : Plot.text([d.thresholdUsd], { y: (v: number) => v, frameAnchor: 'left', dx: 6, dy: -10, textAnchor: 'start', fill: '#f0bf00', ...halo, text: (v: number) => `Callback threshold ${usdShort(v)}` }),
      Plot.text([d.active], { x: 'daysAgo', y: 'usd', dx: -14, textAnchor: 'end', fill: t.ink, fontWeight: 600, ...halo, text: (p: ScatterPoint) => usdShort(p.usd) }),
      d.splits.length === 0
        ? null
        : Plot.text([d.splits[d.splits.length - 1]], {
            x: 'daysAgo',
            y: 'usd',
            dx: -14,
            dy: 14,
            textAnchor: 'end',
            fill: '#f0bf00',
            ...halo,
            text: () => `${d.splits.length} acct transfers (${usdShort(d.splits.reduce((a, b) => a + b.usd, 0))})`,
          }),
      d.note === null
        ? null
        : Plot.text([d.note], {
            frameAnchor: 'bottom-left',
            lineAnchor: 'bottom',
            dx: 8,
            dy: -8,
            textAnchor: 'start',
            fill: t.muted,
            ...halo,
            lineWidth: (width - m.left - m.right - 24) / 12, // ems at 12 px
            lineHeight: 1.4,
            ariaDescription: 'note',
          }),
    ],
  })
}

export interface OutlierScatterProps {
  f: CaseFixture
  s: CaseState
}

/** Disbursement history against the active request. Plot loads with this chunk, never with the Overview. */
export default function OutlierScatter({ f, s }: OutlierScatterProps) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number] | null>(null)

  useEffect(() => {
    const el = box.current!
    // whole 8 px steps: a re-render that nudges the box by a pixel cannot loop
    const measure = () => setSize((o) => {
      const n: [number, number] = [Math.floor(el.clientWidth / 8) * 8, el.clientHeight]
      return o && o[0] === n[0] && o[1] === n[1] ? o : n
    })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = box.current!
    if (!size || size[0] <= 0) return
    el.replaceChildren(chart(f, s, size[0], size[1], readTokens(el)))
    return () => el.replaceChildren()
  }, [f, s.adapter_mode, s.structuring_on, size]) // eslint-disable-line react-hooks/exhaustive-deps

  const d = scatterData(f, s)
  return (
    <div
      ref={box}
      className="lin-scatter-plot"
      role="img"
      aria-label={
        `${f.id} request ${usd(d.active.usd)} today` +
        (d.medianUsd !== null ? ` against a sample 12-month history, median ${usd(d.medianUsd)}` : `. ${d.note}`) +
        (d.splits.length
          ? `, with ${d.splits.length} simulated prior transfers across accounts totaling ${usd(d.splits.reduce((a, b) => a + b.usd, 0))}.`
          : '.')
      }
      data-testid="outlier-scatter"
      data-baseline={d.baseline.length}
      data-splits={d.splits.length}
      data-active-fill={d.activeFill}
    />
  )
}
