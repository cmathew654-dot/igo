import { useEffect, useRef, useState } from 'react'
import { init, use, type ECharts } from 'echarts/core'
import { HeatmapChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { CaseId } from '../../types'
import { ariaSummary, scoresAttr, shortCode, STAGES, type HeatRow } from './heatmap'

use([HeatmapChart, GridComponent, TooltipComponent, VisualMapComponent, CanvasRenderer])

// The spec's four stops (score 0..3) and the hairline; every other colour comes from the linear tokens.
const STOPS = ['#1a1d22', '#27a644', '#d4a72c', '#eb5757']
const HAIRLINE = '#24282c'
const STATE_WORD = ['Not applicable', 'Cleared', 'Due', 'Blocked']
const NARROW = '(max-width: 639px)'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

type Tokens = Record<'bg' | 'shade' | 'border' | 'ink' | 'ink2' | 'muted' | 'sans', string>
const readTokens = (el: HTMLElement): Tokens => {
  const cs = getComputedStyle(el)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  return { bg: v('--bg-base'), shade: v('--bg-shade'), border: v('--border-thin'), ink: v('--ink'), ink2: v('--ink-2'), muted: v('--ink-muted'), sans: v('--sans') }
}

/** Grid insets in px, also published on the wrapper so e2e can aim a click at a cell. */
// narrow: two-line stage names need more room above the slider
const insets = (narrow: boolean) => ({ top: 24, right: narrow ? 2 : 20, bottom: narrow ? 84 : 68, left: narrow ? 36 : 108 })
// below 640 px six columns get ~44 px each: short two-line stage names, no ×N counts in the squares
const NARROW_STAGES = ['Trigger', 'Notice\nT+2', 'Hold\nT+15', 'Ext\n+10/30', 'Report', 'Release\nGate']

function buildOption(rows: HeatRow[], t: Tokens, narrow: boolean, sel: { case_id: CaseId; id: string } | null) {
  const data = rows
    .flatMap((r, y) =>
      r.cells.map((h, x) => ({
        picked: sel?.case_id === r.case_id && h.ids.includes(sel.id),
        value: [x, y, h.score],
        label: { color: h.score === 0 ? t.muted : t.bg },
      })),
    )
    // the selected square draws last so its neighbours' gap strokes cannot cover its ink border
    .sort((a, b) => Number(a.picked) - Number(b.picked))
    .map(({ picked, ...d }) => (picked ? { ...d, itemStyle: { borderColor: t.ink, borderWidth: 2 } } : d))
  const text = { color: t.muted, fontFamily: t.sans, fontSize: 12 }
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: t.sans },
    animationDurationUpdate: 160,
    tooltip: {
      position: 'top',
      appendTo: 'body', // the sideways scroller would clip it above the first row
      backgroundColor: t.shade,
      borderColor: t.border,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: t.ink2, fontFamily: t.sans, fontSize: 12 },
      className: 'lin-heat-tip',
      extraCssText: `border-radius: 8px; box-shadow: 0 8px 24px -12px rgb(0 0 0 / 0.8); font-variant-numeric: tabular-nums; max-width: 280px; white-space: normal;`,
      formatter: (p: { value: [number, number, number] }) => {
        const [x, y] = p.value
        const r = rows[y]
        const h = r.cells[x]
        const c = h.cell
        const more = h.count > 1 ? ` · ${h.count} in this stage` : ''
        return (
          `<div class="lin-heat-tip-k">${esc(r.label)} · ${esc(STAGES[x])}</div>` +
          (c
            ? `<div class="lin-heat-tip-t">${esc(c.label)}</div><div class="lin-heat-tip-c">${esc(c.citation)}</div>` +
              `<div class="lin-heat-tip-s" data-score="${h.score}">${esc(STATE_WORD[h.score])}${esc(more)}</div>`
            : `<div class="lin-heat-tip-s" data-score="0">No rules in this stage</div>`)
        )
      },
    },
    grid: insets(narrow),
    xAxis: {
      type: 'category',
      data: narrow ? NARROW_STAGES : STAGES,
      splitArea: { show: false },
      axisLine: { lineStyle: { color: HAIRLINE } },
      axisTick: { show: false },
      axisLabel: { ...text, interval: 0, margin: 10, lineHeight: 14 },
    },
    yAxis: {
      type: 'category',
      inverse: true, // C01 on top, as in the sidebar
      data: rows.map((r) => (narrow ? r.case_id : r.label)),
      axisLine: { lineStyle: { color: HAIRLINE } },
      axisTick: { show: false },
      axisLabel: { ...text, color: t.ink2, margin: 12 },
    },
    visualMap: {
      min: 0,
      max: 3,
      precision: 0,
      calculable: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 8,
      itemWidth: 8,
      itemHeight: narrow ? 150 : 260,
      // the end words name the scale; handle values would sit on the stage names above
      text: ['Blocked', 'N/A'],
      textGap: 12,
      formatter: () => '',
      textStyle: text,
      inRange: { color: STOPS },
      outOfRange: { color: [t.shade], opacity: 0.35 },
      handleStyle: { color: t.ink2, borderColor: t.bg, borderWidth: 2 },
      indicatorStyle: { color: t.ink, borderColor: t.bg },
      dimension: 2,
    },
    series: [
      {
        type: 'heatmap',
        data,
        label: {
          show: true,
          fontFamily: t.sans,
          fontSize: narrow ? 11 : 12,
          fontWeight: 600,
          formatter: (p: { value: [number, number] }) => {
            const code = shortCode(rows[p.value[1]].cells[p.value[0]])
            return narrow ? code.split(' ')[0] : code
          },
        },
        itemStyle: { borderColor: t.bg, borderWidth: 3, borderRadius: 4 },
        emphasis: { itemStyle: { borderColor: t.muted, borderWidth: 2 } },
      },
    ],
  }
}

export interface RuleHeatmapProps {
  rows: HeatRow[]
  selected: { case_id: CaseId; id: string } | null
  onPick: (case_id: CaseId, id: string) => void
}

export default function RuleHeatmap({ rows, selected, onPick }: RuleHeatmapProps) {
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<{ c: ECharts; t: Tokens } | null>(null)
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches)
  const live = useRef({ rows, onPick })
  live.current = { rows, onPick }

  useEffect(() => {
    const el = box.current!
    const c = init(el, 'dark', { renderer: 'canvas' })
    chart.current = { c, t: readTokens(el) }
    c.on('click', (e) => {
      const [x, y] = (e.value as number[]) ?? []
      const r = live.current.rows[y]
      const cell = r?.cells[x]?.cell
      if (cell) live.current.onPick(r.case_id, cell.id)
    })
    const ro = new ResizeObserver(() => c.resize())
    ro.observe(el)
    const mq = window.matchMedia(NARROW)
    const onMq = () => setNarrow(mq.matches)
    mq.addEventListener('change', onMq)
    return () => {
      mq.removeEventListener('change', onMq)
      ro.disconnect()
      c.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    const { c, t } = chart.current!
    c.setOption(buildOption(rows, t, narrow, selected))
  }, [rows, narrow, selected])

  const g = insets(narrow)
  return (
    <div className="lin-heat-scroll">
      <div
        ref={box}
        className="lin-heat"
        role="img"
        aria-label={ariaSummary(rows)}
        data-testid="rule-heatmap"
        data-scores={scoresAttr(rows)}
        data-grid={`${g.top} ${g.right} ${g.bottom} ${g.left}`}
      />
    </div>
  )
}
