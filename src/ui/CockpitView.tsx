import { useState, type ReactNode } from 'react'
import type { CaseId, CaseState } from '../types'
import { deskState } from '../state/selectors'
import { BRAND } from '../brand'
import { RULESET_VERSION } from '../rules/statutes'
import { toDateInt } from '../rules/calendar'
import { formatDateInt } from '../format'
import { TRUTH_LABELS } from '../export/packet'
import type { Dispatch, View } from './view'
import type { Ledger } from './useLedger'
import { Header } from './Strip'
import { EventDelta } from './Evidence'
import { Drafts } from './Decision'
import { ExportPanel } from './ExamPacket'
import { AnalyticsRow } from './AnalyticsRow'
import { CASE_CLASS_LABEL } from './labels'
import { Conveyor } from '../desk/Conveyor'
import type { ConveyorBlock, Telemetry } from '../desk/model'

type DockTab = 'delta' | 'drafts' | 'export'
const DOCK_TABS: Array<[DockTab, string]> = [
  ['delta', 'Event Delta'],
  ['drafts', 'Drafts'],
  ['export', 'Exam Export'],
]

export interface CockpitProps {
  v: View
  state: CaseState
  dispatch: Dispatch
  ledger: Ledger
  chainOk: boolean
  blocks: ConveyorBlock[]
  telemetry: Telemetry
  brandOpen: 'payoff' | 'hover' | null
  onBrandHover: (on: boolean) => void
  settle: boolean
  hidden: boolean
  modeToggle: ReactNode
  onExport: () => void
  onPrint: () => void
  // shared with the linear view, built once in App
  flow: ReactNode
  matrix: ReactNode
  detail: ReactNode
  ledgerRail: ReactNode
}

/** The original obsidian cockpit, moved here unchanged so App only switches views. */
export function CockpitView(p: CockpitProps) {
  const { v, state, dispatch, ledger, chainOk, blocks, telemetry } = p
  const [dockTab, setDockTab] = useState<DockTab>('delta')
  const load = (case_id: CaseId) => dispatch({ type: 'LOAD_CASE', case_id })
  return (
    <div className="shell" data-settle={p.settle} aria-hidden={p.hidden || undefined}>
      <Header
        regime={state.regime}
        role={state.role}
        dispatch={dispatch}
        brandOpen={p.brandOpen}
        onBrandHover={p.onBrandHover}
        onReset={() => dispatch({ type: 'RESET' })}
        onExport={p.onExport}
        modeToggle={p.modeToggle}
      />

      <div className="desk-band">
        <Conveyor blocks={blocks} telemetry={telemetry} head={ledger.entries[ledger.entries.length - 1]?.entry_hash ?? null} onSelect={load} />
      </div>

      <main className="desk-split">
        <div className="desk-flow">{p.flow}</div>
        <div className="desk-side">
          <header className="desk-caption">
            <p className="desk-caption-meta">
              <span className="desk-caption-id">{v.f.id}</span>
              <span>{v.f.client.display_name}</span>
              <span>{CASE_CLASS_LABEL[v.cls]}</span>
              <span className="desk-caption-state" data-testid="desk-state">
                {deskState(v.f, state)}
              </span>
            </p>
            <h2 className="desk-title">{v.f.title}</h2>
          </header>
          {p.matrix}
        </div>
        {/* a grid sibling, not inside .desk-side: on desktop it opens a second row, so the flow keeps the closed-matrix height */}
        {p.detail}
      </main>

      <AnalyticsRow f={v.f} s={state} blocks={blocks} onSelect={load} />

      <section className="desk-dock" aria-label="Evidence and audit">
        <div className="dock-left">
          <div className="tabs dock-tabs" role="tablist" aria-label="Case workspace">
            {DOCK_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`dock-tab-${id}`}
                aria-selected={dockTab === id}
                aria-controls="dock-panel"
                className="tab dock-tab"
                data-testid={`dock-tab-${id}`}
                onClick={() => setDockTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="dock-panel" id="dock-panel" role="tabpanel" aria-labelledby={`dock-tab-${dockTab}`}>
            {dockTab === 'delta' && <EventDelta v={v} dispatch={dispatch} />}
            {dockTab === 'drafts' && <Drafts v={v} />}
            {dockTab === 'export' && <ExportPanel v={v} ledger={ledger} chainOk={chainOk} onPrint={p.onPrint} />}
          </div>
        </div>
        <div className="dock-right">{p.ledgerRail}</div>
      </section>

      <footer className="foot">
        <p className="truth" data-testid="truth-chip">
          <span className="truth-chip">{TRUTH_LABELS.join(' · ')}</span>
          <span className="truth-pii">Synthetic demo only — do not enter real client PII.</span>
        </p>
        <span>
          {BRAND.name} · {BRAND.expansion} · built by {BRAND.author}, {BRAND.authorCredentials}
        </span>
        <span>Statute data verified {formatDateInt(toDateInt(RULESET_VERSION))} · all clocks computed in the browser, nothing leaves this page</span>
      </footer>
    </div>
  )
}
