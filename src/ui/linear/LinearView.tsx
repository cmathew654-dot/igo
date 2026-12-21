import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Command, FileDown, Inbox, LayoutGrid, Menu } from 'lucide-react'
import type { CaseId, CaseState } from '../../types'
import type { ConveyorBlock, MatrixColumn, Telemetry } from '../../desk/model'
import { structuringLabel } from '../../desk/model'
import type { Dispatch, View } from '../view'
import { Segmented } from '../controls'
import { ADAPTER_MODES, REGIMES, ROLES } from '../labels'
import { Drafts } from '../Decision'
import { BUCKET_LABEL, caseRow } from './overview'
import { DashboardPanel } from './DashboardPanel'
import { Overview } from './OverviewPanel'
import { CaseRulesPanel } from './CaseRulesPanel'
import OutlierScatter from './OutlierScatter'

function Scatter({ v, state, dispatch }: { v: View; state: CaseState; dispatch: Dispatch }) {
  const f = v.f
  if (f.event.trailing_12mo_median_disbursement_usd === null) {
    return (
      <section className="lin-scatter lin-scatter-empty" aria-labelledby="lin-scatter-h">
        <h3 className="lin-scatter-title" id="lin-scatter-h">
          Disbursement history
        </h3>
        <p className="lin-note">No prior 12-month disbursement history is on file for this account.</p>
      </section>
    )
  }
  return (
    <section className="lin-scatter" aria-labelledby="lin-scatter-h">
      <div className="lin-scatter-head">
        <h3 className="lin-scatter-title" id="lin-scatter-h">
          Disbursement comparison
        </h3>
        {f.structuring && (
          <label className="lin-switch lin-scatter-switch" data-testid="structuring-toggle-scatter">
            <input type="checkbox" role="switch" checked={state.structuring_on} onChange={(e) => dispatch({ type: 'TOGGLE_STRUCTURING', on: e.target.checked })} />
            <span className="lin-switch-track" aria-hidden="true" />
            <span>{structuringLabel(f.structuring)}</span>
          </label>
        )}
      </div>
      <OutlierScatter f={f} s={state} />
    </section>
  )
}

function SignalFacts({ s, isEstate }: { s: CaseState; isEstate: boolean }) {
  const sig = s.signal
  if (!sig) return null
  if (sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE') {
    return (
      <p className="lin-note lin-sig-warn">
        The identity provider did not respond. Automated clearance is disabled; complete manual callback review before approving.
      </p>
    )
  }
  const fmtAge = (days: number | null) =>
    days === null ? '—' : days >= 365 ? `${Math.round(days / 365)} yr` : `${days} day${days === 1 ? '' : 's'}`
  const yn = (b: boolean | null, bad: string, good: string) => (b === null ? 'Not checked' : b ? bad : good)
  const rows: Array<[string, string, boolean]> = [
    ['Phone tenure', fmtAge(sig.phone_tenure_days), (sig.phone_tenure_days ?? 999) < 30],
    ['Email age', fmtAge(sig.email_age_days), (sig.email_age_days ?? 999) < 30],
    ['Carrier swap', yn(sig.carrier_swap_flag, 'Detected recently', 'None detected'), sig.carrier_swap_flag === true],
    ['SIM swap', yn(sig.sim_swap_indicator, 'Detected recently', 'None detected'), sig.sim_swap_indicator === true],
    ['VoIP line', yn(sig.voip_flag, 'Yes (virtual line)', 'No'), sig.voip_flag === true],
    ['Location mismatch', yn(sig.device_geo_mismatch, 'Mismatch flagged', 'Normal'), sig.device_geo_mismatch === true],
    ['Payee entity match', sig.beneficiary_entity_match === null ? 'Not checked' : sig.beneficiary_entity_match ? 'Matches expected payee' : 'No match on file', sig.beneficiary_entity_match === false],
  ]
  return (
    <section className="lin-sig-checks" aria-label="Identity fields checked">
      {isEstate && (
        <p className="lin-note lin-sig-estate">
          Checks the claimant&apos;s phone and email only — does not verify death certificates, wills, or beneficiary authority.
        </p>
      )}
      <dl className="lin-sig-grid">
        {rows.map(([k, val, flag]) => (
          <div key={k} data-flag={flag || undefined}>
            <dt>{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export type LinearTab = 'overview' | 'activity' | 'signals' | 'flow' | 'rules' | 'drafts'
export const LINEAR_TABS: Array<[LinearTab, string]> = [
  ['overview', 'Overview'],
  ['activity', 'Activity'],
  ['signals', 'Signals'],
  ['flow', 'Flow'],
  ['rules', 'Rules'],
  ['drafts', 'Drafts'],
]

const TONE_WASH = { danger: 'error', warn: 'warning', ok: 'success' } as const
const narrow = () => window.matchMedia('(max-width: 1023px)').matches

export interface LinearProps {
  v: View
  state: CaseState
  states: Record<CaseId, CaseState>
  dispatch: Dispatch
  blocks: ConveyorBlock[]
  telemetry: Telemetry
  columns: MatrixColumn[]
  tab: LinearTab
  dashOpen: boolean
  onDashOpen: (open: boolean) => void
  onOpenCase: (id: CaseId, tab?: LinearTab) => void
  chainBrokenByCase: Partial<Record<CaseId, boolean>>
  onTab: (t: LinearTab) => void
  settle: boolean
  hidden: boolean
  onExport: () => void
  onPalette: () => void
  flow: ReactNode
  ledgerRail: ReactNode
}

export function LinearView(p: LinearProps) {
  const { v, state, dispatch } = p
  const [drawer, setDrawer] = useState(false)
  const side = useRef<HTMLElement>(null)
  const load = (case_id: CaseId, targetTab?: LinearTab) => {
    p.onOpenCase(case_id, targetTab)
    setDrawer(false)
  }
  const openHome = () => {
    p.onDashOpen(true)
    setDrawer(false)
  }
  const openQueue = () => (narrow() ? setDrawer((d) => !d) : side.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus())
  const tabs = useRef<HTMLDivElement>(null)
  const [rule, setRule] = useState<{ x: number; w: number }>({ x: 0, w: 0 })

  useLayoutEffect(() => {
    if (p.dashOpen) return
    const bar = tabs.current
    if (!bar) return
    const sync = () => {
      const btn = bar.querySelector<HTMLElement>(`[data-testid="tab-${p.tab}"]`)
      if (btn) setRule({ x: btn.offsetLeft, w: btn.offsetWidth })
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [p.tab, p.dashOpen])

  return (
    <div className="lin lin-no-rail" data-settle={p.settle} data-drawer={drawer} aria-hidden={p.hidden || undefined} inert={p.hidden || undefined} data-testid="linear-shell">
      <nav className="lin-rail lin-rail-narrow" aria-label="Case queue">
        <button type="button" className="lin-rail-btn" aria-label="Case queue" title="Case queue" data-testid="rail-queue" aria-expanded={drawer} onClick={openQueue}>
          <Inbox size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </nav>

      <aside className="lin-side" ref={side} aria-label="Cases" data-testid="linear-sidebar">
        <header className="lin-side-head">
          <button
            type="button"
            className="lin-brand lin-brand-btn"
            data-testid="brand-home"
            title="In Good Order — Return to Dashboard"
            aria-label="In Good Order — Return to Dashboard"
            onClick={openHome}
          >
            <span className="lin-bw"><strong>I</strong><span className="lin-bt"><span>n</span></span></span>
            <span className="lin-bw"><strong>G</strong><span className="lin-bt"><span>ood</span></span></span>
            <span className="lin-bw"><strong>O</strong><span className="lin-bt"><span>rder</span></span></span>
          </button>
        </header>

        <button
          type="button"
          className="lin-nav-home"
          aria-current={p.dashOpen ? 'page' : undefined}
          data-testid="nav-dashboard"
          onClick={openHome}
        >
          <LayoutGrid size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Dashboard</span>
          <kbd className="lin-case-key" aria-hidden="true">D</kbd>
        </button>

        <p className="lin-side-k" id="lin-cases-h">
          Cases
        </p>
        <ul className="lin-cases" aria-labelledby="lin-cases-h">
          {p.blocks.map((b, n) => {
            const r = caseRow(b, p.states[b.case_id])
            return (
              <li key={r.id}>
                <button type="button" className="lin-case" aria-current={!p.dashOpen && r.active ? 'true' : undefined} data-testid={`case-row-${r.id}`} onClick={() => load(r.id)}>
                  <span className="lin-dot" data-wash={TONE_WASH[r.tone]} aria-hidden="true" />
                  <span className="lin-case-id">{r.id}</span>
                  <span className="lin-case-name">{r.client}</span>
                  <span className="lin-case-amt">{r.amount}</span>
                  <span className="lin-case-sub">
                    <span data-bucket={r.bucket}>{BUCKET_LABEL[r.bucket]}</span>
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
          <p className="lin-foot-k">Demo controls</p>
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
            {p.dashOpen ? (
              <span className="lin-crumb-here" aria-current="page">
                Dashboard
              </span>
            ) : (
              <>
                <button
                  type="button"
                  className="lin-crumb-btn"
                  onClick={() => {
                    openHome()
                    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="nav-dashboard"]')?.focus())
                  }}
                >
                  Dashboard
                </button>
                <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" className="lin-crumb-sep" />
                <span className="lin-crumb-here" aria-current="page">
                  <span className="lin-num">{v.f.id}</span> · {v.f.client.display_name}
                </span>
              </>
            )}
          </nav>
          <div className="lin-crumb-actions">
            <button type="button" className="lin-pill lin-pill-icon" onClick={p.onPalette} aria-label="Command palette (Ctrl or ⌘ K)" data-testid="crumb-palette">
              <Command size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="lin-pill-text">K</span>
            </button>
            <button type="button" className="lin-pill" onClick={p.onExport} data-testid="btn-export">
              <FileDown size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="lin-pill-text">Export</span>
            </button>
          </div>
        </header>

        {!p.dashOpen && (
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
            <span className="lin-tab-rule" aria-hidden="true" style={{ width: `${rule.w}px`, transform: `translateX(${rule.x}px)` }} />
          </div>
        )}

        <div className="lin-panel" id="lin-panel" role="tabpanel" aria-labelledby={p.dashOpen ? undefined : `lin-tab-${p.tab}`} data-tab={p.dashOpen ? 'dashboard' : p.tab}>
          {p.dashOpen ? (
            <DashboardPanel states={p.states} chainBrokenByCase={p.chainBrokenByCase} onOpenCase={(id, t) => load(id, t ?? 'overview')} />
          ) : (
            <div className="lin-tab-stage" key={p.tab}>
              {p.tab === 'overview' && <Overview key={v.f.id} v={v} dispatch={dispatch} telemetry={p.telemetry} columns={p.columns} onTab={p.onTab} />}
              {p.tab === 'activity' && <div className="lin-wide">{p.ledgerRail}</div>}
              {p.tab === 'signals' && (
                <div className="lin-doc lin-signals" data-testid="signals">
                  <h2 className="lin-h2">Identity check</h2>
                  <Segmented
                    name="adapter"
                    legend="Simulate check outcome"
                    className="lin-seg"
                    value={state.adapter_mode}
                    options={ADAPTER_MODES}
                    onChange={(mode) => dispatch({ type: 'SET_ADAPTER_MODE', mode })}
                    testid={(m) => `adapter-${m}`}
                  />
                  <p className="lin-sig-status-row">
                    <span className="lin-sig-status lin-num" data-testid="signal-status">
                      {state.signal
                        ? state.signal.status === 'TIMEOUT' || state.signal.status === 'UNAVAILABLE'
                          ? 'Offline · timed out'
                          : `${state.signal.risk_band === 'HIGH' ? 'High risk flagged' : state.signal.risk_band === 'LOW' ? 'Low risk' : `${state.signal.risk_band} risk`} · Online`
                        : 'Checking identity…'}
                    </span>
                  </p>
                  <SignalFacts s={state} isEstate={v.cls === 'NON_2165_ESTATE_HOLD'} />
                  <Scatter v={v} state={state} dispatch={dispatch} />
                  <details className="lin-raw">
                    <summary>Technical response (raw JSON)</summary>
                    <pre className="lin-json" data-testid="signal-json" tabIndex={0} aria-label="Signal response JSON">
                      {JSON.stringify(state.signal, (k, val) => (k === 'synthetic_id_score' || k === 'latency_ms' ? undefined : val), 2)}
                    </pre>
                  </details>
                </div>
              )}
              {p.tab === 'flow' && <div className="lin-flow-wrap">{p.flow}</div>}
              {p.tab === 'rules' && <CaseRulesPanel v={v} dispatch={dispatch} />}
              {p.tab === 'drafts' && (
                <div className="lin-wide lin-drafts">
                  <Drafts v={v} />
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="lin-foot" data-testid="truth-chip">
          <span>Interactive demo · sample data only · nothing leaves your browser.</span>
        </footer>
      </main>
    </div>
  )
}
