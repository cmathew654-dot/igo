import { lazy, Suspense, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Command, FileDown, Gauge, Inbox, Menu } from 'lucide-react'
import type { CaseId, CaseState } from '../../types'
import { TRUTH_LABELS } from '../../export/packet'
import type { ConveyorBlock, MatrixColumn, Telemetry } from '../../desk/model'
import type { Dispatch, View } from '../view'
import { Segmented } from '../controls'
import { ADAPTER_MODES, REGIMES, ROLES } from '../labels'
import { Drafts } from '../Decision'
import { Wordmark } from '../Wordmark'
import { Adapter } from '../AnalyticsRow'
import { caseRow } from './overview'
import { Overview } from './OverviewPanel'
import { heatGrid } from './heatmap'

// ECharts loads with the Rules tab, never on the Overview's first paint.
const RuleHeatmap = lazy(() => import('./RuleHeatmap'))

export type LinearTab = 'overview' | 'activity' | 'signals' | 'flow' | 'rules' | 'drafts'
export const LINEAR_TABS: Array<[LinearTab, string]> = [
  ['overview', 'Overview'],
  ['activity', 'Activity'],
  ['signals', 'Signals'],
  ['flow', 'Flow'],
  ['rules', 'Rules'],
  ['drafts', 'Drafts'],
]

export type Mode = 'linear' | 'cockpit'

/** `Linear | Cockpit` pill pair, shown in both views' headers. */
export function ModeToggle({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div className="mode-toggle" role="group" aria-label="Workbench mode (M)" title="Workbench mode · M">
      {(['linear', 'cockpit'] as const).map((m) => (
        <button key={m} type="button" className="mode-opt" aria-pressed={mode === m} data-testid={`mode-${m}`} onClick={() => onMode(m)}>
          {m === 'linear' ? 'Linear' : 'Cockpit'}
        </button>
      ))}
    </div>
  )
}

const TONE_WASH ={ danger: 'error', warn: 'warning', ok: 'success' } as const
const narrow = () => window.matchMedia('(max-width: 1023px)').matches

export interface LinearProps {
  v: View
  state: CaseState
  states: Record<CaseId, CaseState> // every case, unvisited ones from their initial state
  dispatch: Dispatch
  blocks: ConveyorBlock[]
  telemetry: Telemetry
  columns: MatrixColumn[]
  tab: LinearTab
  onTab: (t: LinearTab) => void
  brandOpen: 'payoff' | 'hover' | null
  onBrandHover: (on: boolean) => void
  settle: boolean
  hidden: boolean
  modeToggle: ReactNode
  onCockpit: () => void
  onExport: () => void
  onPalette: () => void
  flow: ReactNode
  matrix: ReactNode
  detail: ReactNode
  ledgerRail: ReactNode
  cellSel: { case_id: CaseId; id: string } | null
  onPickCell: (case_id: CaseId, id: string) => void
}

export function LinearView(p: LinearProps) {
  const { v, state, dispatch } = p
  const [drawer, setDrawer] = useState(false)
  const side = useRef<HTMLElement>(null)
  const load = (case_id: CaseId) => {
    dispatch({ type: 'LOAD_CASE', case_id })
    setDrawer(false)
  }
  const openQueue = () => (narrow() ? setDrawer((d) => !d) : side.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus())
  const tabs = useRef<HTMLDivElement>(null)

  return (
    <div className="lin" data-settle={p.settle} data-drawer={drawer} aria-hidden={p.hidden || undefined} data-testid="linear-shell">
      <nav className="lin-rail" aria-label="Workbench">
        <button type="button" className="lin-rail-btn" aria-label="Case queue" title="Case queue" data-testid="rail-queue" aria-expanded={drawer} onClick={openQueue}>
          <Inbox size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="lin-rail-btn" aria-label="Export packet (E)" title="Export packet · E" onClick={p.onExport}>
          <FileDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="lin-rail-btn" aria-label="Switch to Cockpit (M)" title="Switch to Cockpit · M" data-testid="rail-cockpit" onClick={p.onCockpit}>
          <Gauge size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="lin-rail-btn" aria-label="Command palette (Ctrl or ⌘ K)" title="Command palette · ⌘K" onClick={p.onPalette}>
          <Command size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </nav>

      <aside className="lin-side" ref={side} aria-label="Cases" data-testid="linear-sidebar">
        <header className="lin-side-head">
          <h1
            className="lin-brand"
            tabIndex={0}
            onMouseEnter={() => p.onBrandHover(true)}
            onMouseLeave={() => p.onBrandHover(false)}
            onFocus={() => p.onBrandHover(true)}
            onBlur={() => p.onBrandHover(false)}
          >
            <Wordmark open={p.brandOpen !== null} anchor="start" tempo={p.brandOpen === 'payoff' ? 'payoff' : 'hover'} />
          </h1>
          <span className="lin-badge">Synthetic · Local</span>
        </header>

        <p className="lin-side-k" id="lin-cases-h">
          Cases
        </p>
        <ul className="lin-cases" aria-labelledby="lin-cases-h">
          {p.blocks.map((b, n) => {
            const r = caseRow(b, p.states[b.case_id])
            return (
              <li key={r.id}>
                <button type="button" className="lin-case" aria-current={r.active} data-testid={`case-row-${r.id}`} onClick={() => load(r.id)}>
                  <span className="lin-dot" data-wash={TONE_WASH[r.tone]} aria-hidden="true" />
                  <span className="lin-case-id">{r.id}</span>
                  <span className="lin-case-name">{r.client}</span>
                  <span className="lin-case-amt">{r.amount}</span>
                  <span className="lin-case-sub">
                    <span data-bucket={r.bucket}>{r.bucket}</span>
                    {r.due && <span>until {r.due}</span>}
                  </span>
                  <kbd className="lin-case-key" aria-hidden="true">
                    {n + 1}
                  </kbd>
                </button>
              </li>
            )
          })}
        </ul>

        <div className="lin-side-foot">
          <Segmented
            name="regime"
            legend="Regime"
            className="lin-seg"
            value={state.regime}
            options={REGIMES.map((r) => ({ value: r.value, label: r.label, title: r.long }))}
            onChange={(regime) => dispatch({ type: 'SET_REGIME', regime })}
            testid={(r) => `regime-${r}`}
          />
          <Segmented
            name="role"
            legend="Reviewer"
            className="lin-seg"
            value={state.role}
            options={ROLES.map((r) => ({ value: r.value, label: r.label, title: r.long }))}
            onChange={(role) => dispatch({ type: 'SET_ROLE', role })}
            testid={(r) => `role-${r}`}
          />
        </div>
      </aside>
      <div className="lin-scrim" aria-hidden="true" onClick={() => setDrawer(false)} />

      <main className="lin-main">
        <header className="lin-crumb">
          <button type="button" className="lin-crumb-menu" aria-label="Open case queue" aria-expanded={drawer} onClick={() => setDrawer(true)}>
            <Menu size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <nav className="lin-crumb-path" aria-label="Breadcrumb">
            <span className="lin-crumb-root">Cases</span>
            <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" className="lin-crumb-sep" />
            <span className="lin-crumb-here" aria-current="page">
              <span className="lin-num">{v.f.id}</span> · {v.f.client.display_name}
            </span>
          </nav>
          <div className="lin-crumb-actions">
            <button type="button" className="lin-pill lin-pill-icon" onClick={p.onPalette} aria-label="Command palette (Ctrl or ⌘ K)" data-testid="crumb-palette">
              <Command size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="lin-pill-text">K</span>
            </button>
            {p.modeToggle}
            <button type="button" className="lin-pill" onClick={p.onExport} data-testid="btn-export">
              <FileDown size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="lin-pill-text">Export</span>
            </button>
          </div>
        </header>

        <div
          className="lin-tabs"
          role="tablist"
          aria-label="Case views"
          ref={tabs}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
            const n = LINEAR_TABS.findIndex(([id]) => id === p.tab)
            const next = LINEAR_TABS[(n + (e.key === 'ArrowRight' ? 1 : LINEAR_TABS.length - 1)) % LINEAR_TABS.length][0]
            p.onTab(next)
            tabs.current?.querySelector<HTMLElement>(`#lin-tab-${next}`)?.focus()
          }}
        >
          {LINEAR_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`lin-tab-${id}`}
              className="lin-tab"
              aria-selected={p.tab === id}
              aria-controls="lin-panel"
              tabIndex={p.tab === id ? 0 : -1}
              data-testid={`tab-${id}`}
              onClick={() => p.onTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="lin-panel" id="lin-panel" role="tabpanel" aria-labelledby={`lin-tab-${p.tab}`} data-tab={p.tab}>
          {p.tab === 'overview' && <Overview key={v.f.id} v={v} dispatch={dispatch} telemetry={p.telemetry} columns={p.columns} />}
          {p.tab === 'activity' && <div className="lin-wide">{p.ledgerRail}</div>}
          {p.tab === 'signals' && (
            <div className="lin-doc lin-signals" data-testid="signals">
              <h2 className="lin-h2">Identity signal</h2>
              <Segmented
                name="adapter"
                legend="Mock identity adapter"
                className="lin-seg"
                value={state.adapter_mode}
                options={ADAPTER_MODES}
                onChange={(mode) => dispatch({ type: 'SET_ADAPTER_MODE', mode })}
                testid={(m) => `adapter-${m}`}
              />
              <p className="lin-sig-status lin-num" data-testid="signal-status">
                {state.signal ? `${state.signal.status} · ${state.signal.latency_ms} ms · ${state.signal.risk_band}` : `${state.adapter_mode} · awaiting signal`}
              </p>
              <pre className="lin-json" data-testid="signal-json" tabIndex={0} aria-label="Signal response JSON">
                {JSON.stringify(state.signal, null, 2)}
              </pre>
              <Adapter s={state} />
            </div>
          )}
          {p.tab === 'flow' && <div className="desk-flow lin-flow">{p.flow}</div>}
          {p.tab === 'rules' && (
            <div className="lin-wide lin-rules">
              <Suspense
                fallback={
                  <div className="lin-heat-scroll">
                    <div className="lin-heat" aria-hidden="true" />
                  </div>
                }
              >
                <RuleHeatmap rows={heatGrid(p.states, state.case_id, p.columns)} selected={p.cellSel} onPick={p.onPickCell} />
              </Suspense>
              {p.detail}
              {p.matrix}
            </div>
          )}
          {p.tab === 'drafts' && (
            <div className="lin-wide lin-drafts">
              <Drafts v={v} />
            </div>
          )}
        </div>

        <footer className="lin-foot" data-testid="truth-chip">
          <span className="truth-chip">{TRUTH_LABELS.join(' · ')}</span>
          <span>Synthetic demo only — do not enter real client PII.</span>
        </footer>
      </main>
    </div>
  )
}
