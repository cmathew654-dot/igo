import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Action, AdapterMode, CaseId, CaseState, ReviewerAction, StampedAction } from './types'
import { initialState, reducer } from './state/reducer'
import { deskState } from './state/selectors'
import { CASES, CASE_ORDER } from './fixtures/cases'
import { mockAdapter } from './signal/mockAdapter'
import { BRAND } from './brand'
import { RULESET_VERSION } from './rules/statutes'
import { toDateInt } from './rules/calendar'
import { formatDateInt } from './format'
import { TRUTH_LABELS } from './export/packet'
import { derive } from './ui/view'
import { useLedger } from './ui/useLedger'
import { Intro, shouldPlayIntro } from './ui/Intro'
import { Header } from './ui/Strip'
import { EventDelta } from './ui/Evidence'
import { Drafts } from './ui/Decision'
import { LedgerRail } from './ui/Audit'
import { ExamPacket, ExportPanel } from './ui/ExamPacket'
import { AnalyticsRow } from './ui/AnalyticsRow'
import { CASE_CLASS_LABEL, prefersReducedMotion } from './ui/labels'
import { buildConveyor, buildFlowGraph, buildMatrix, buildTelemetry } from './desk/model'
import { Conveyor } from './desk/Conveyor'
import { Matrix } from './desk/Matrix'
import { DetailBar } from './desk/DetailBar'
import { FlowControls, MAX_SCRUB_BD } from './desk/FlowControls'
import FlowPanel from './desk/flow/FlowPanel'
import type { FlowFilter } from './desk/flow/types'

const ADAPTER_CYCLE: AdapterMode[] = ['ANOMALY', 'CLEAN', 'OFFLINE']
type DockTab = 'delta' | 'drafts' | 'export'
const DOCK_TABS: Array<[DockTab, string]> = [
  ['delta', 'Event Delta'],
  ['drafts', 'Drafts'],
  ['export', 'Exam Export'],
]
const PAYOFF_MS = 2600

const typingTarget = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement ||
  (t instanceof HTMLInputElement && !['radio', 'checkbox', 'range', 'button'].includes(t.type)) ||
  (t instanceof HTMLElement && t.isContentEditable)

// ---------- Per-case desk state ----------

interface Desk {
  active: CaseId
  cases: Partial<Record<CaseId, CaseState>>
}

/** One CaseState per visited case. Regime and role are desk-wide; every other action goes to the active case. */
function deskReducer(d: Desk, a: StampedAction): Desk {
  const cur = d.cases[d.active]!
  const each = (fn: (s: CaseState) => CaseState) =>
    Object.fromEntries(Object.entries(d.cases).map(([id, s]) => [id, fn(s!)])) as Desk['cases']
  switch (a.type) {
    case 'LOAD_CASE':
      if (d.cases[a.case_id]) return { ...d, active: a.case_id }
      return { active: a.case_id, cases: { ...d.cases, [a.case_id]: initialState(a.case_id, { regime: cur.regime, role: cur.role, at_utc: a.at_utc }) } }
    case 'SET_REGIME':
    case 'SET_ROLE':
      return { ...d, cases: each((s) => reducer(s, a)) }
    case 'RESET':
      return { ...d, cases: each((s) => initialState(s.case_id, { regime: s.regime, role: s.role, at_utc: a.at_utc })) }
    default:
      return { ...d, cases: { ...d.cases, [d.active]: reducer(cur, a) } }
  }
}

export default function App() {
  const [desk, rawDispatch] = useReducer(deskReducer, null, () => ({
    active: 'C01' as CaseId,
    cases: { C01: initialState('C01', { at_utc: new Date().toISOString() }) },
  }))
  const dispatch = useCallback((a: Action) => rawDispatch({ ...a, at_utc: new Date().toISOString() }), [])
  const state = desk.cases[desk.active]!
  const v = derive(state)

  const [intro, setIntro] = useState(shouldPlayIntro)
  const [settle, setSettle] = useState(false)
  // The lift already revealed the desk; settle only softens the hard cut of a skip.
  const endIntro = useCallback((skipped: boolean) => {
    setIntro(false)
    setSettle(skipped)
  }, [])

  const [packetOpen, setPacketOpen] = useState(false)
  const [printPacket, setPrintPacket] = useState(false)
  const [dockTab, setDockTab] = useState<DockTab>('delta')
  const [brandHover, setBrandHover] = useState(false)
  const [payoff, setPayoff] = useState(false)
  const [dismissed, setDismissed] = useState<CaseState['last_denial']>(null)
  // Selections belong to one case: a switch drops them.
  const [cellSel, setCellSel] = useState<{ case_id: CaseId; id: string } | null>(null)
  const [linkSel, setLinkSel] = useState<{ case_id: CaseId; id: string } | null>(null)
  const [filter, setFilter] = useState<FlowFilter>('all')
  const [flowInset, setFlowInset] = useState(0)
  const cellId = cellSel?.case_id === state.case_id ? cellSel.id : null
  const linkId = linkSel?.case_id === state.case_id ? linkSel.id : null

  const onTampered = useCallback(() => dispatch({ type: 'SET_TAMPERED', tampered: true }), [dispatch])
  const ledger = useLedger(state.log, onTampered)
  const broken = ledger.verdict && !ledger.verdict.ok ? ledger.verdict : null
  const chainOk = !state.tampered && !broken

  // Identity signal for the active case: re-request whenever it is cleared (first visit, reset, adapter switch).
  // The wait is simulated from latency_ms (capped) so the in-flight state is visible; Offline fails closed after it.
  useEffect(() => {
    if (state.signal !== null) return
    let live = true
    let timer: number | undefined
    mockAdapter.request(CASES[state.case_id].signal_request, state.adapter_mode).then((response) => {
      const wait = prefersReducedMotion() ? 0 : Math.min(response.latency_ms, 600)
      timer = window.setTimeout(() => live && dispatch({ type: 'SIGNAL_RECEIVED', response }), wait)
    })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [state.signal, state.case_id, state.adapter_mode, dispatch])

  // Payoff: when the active case turns CLEARED (not when switching to one that already is), the wordmark opens once.
  const prev = useRef({ id: state.case_id, posture: v.posture })
  useEffect(() => {
    const was = prev.current
    prev.current = { id: state.case_id, posture: v.posture }
    if (was.id !== state.case_id || was.posture === 'CLEARED' || v.posture !== 'CLEARED' || prefersReducedMotion()) return
    setPayoff(true)
    const t = window.setTimeout(() => setPayoff(false), PAYOFF_MS)
    return () => clearTimeout(t)
  }, [state.case_id, v.posture])

  const verifyRef = useRef(ledger.verify)
  verifyRef.current = ledger.verify

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        if (packetOpen) setPacketOpen(false)
        else setCellSel(null)
        return
      }
      if (typingTarget(e.target) || packetOpen) return
      const k = e.key.toLowerCase()
      const n = Number(e.key)
      if (n >= 1 && n <= CASE_ORDER.length) dispatch({ type: 'LOAD_CASE', case_id: CASE_ORDER[n - 1] })
      else if (k === 's') dispatch({ type: 'SET_ADAPTER_MODE', mode: ADAPTER_CYCLE[(ADAPTER_CYCLE.indexOf(state.adapter_mode) + 1) % ADAPTER_CYCLE.length] })
      else if (k === 'v') verifyRef.current()
      else if (k === 'e') setPacketOpen(true)
      else if (k === 'r') dispatch({ type: 'RESET' })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, packetOpen, state.adapter_mode])

  const columns = buildMatrix(v, chainOk)
  const cell = cellId ? (columns.flatMap((c) => c.cells).find((c) => c.id === cellId) ?? null) : null
  const blocks = buildConveyor(
    CASE_ORDER.map((id) => ({ f: CASES[id], s: desk.cases[id] ?? initialState(id, { regime: state.regime, role: state.role }) })),
    state.case_id,
  )
  const telemetry = buildTelemetry(v, { ok: chainOk, broken_seq: broken?.broken_seq })
  const controls = (
    <FlowControls
      day={state.scrub_bd}
      placedBd={state.hold.placed_bd}
      bindingBd={state.hold.stage === 'NONE' || state.hold.stage === 'RELEASED' ? null : state.hold.expires_bd}
      dateOf={v.dateOfBd}
      onScrub={(bd) => dispatch({ type: 'SCRUB_TO', bd: Math.min(Math.max(bd, 0), MAX_SCRUB_BD) })}
      mode={state.adapter_mode}
      onMode={(mode) => dispatch({ type: 'SET_ADAPTER_MODE', mode })}
      filter={filter}
      onFilter={setFilter}
      onInset={setFlowInset}
    />
  )
  const d = state.last_denial

  return (
    <>
      {intro && <Intro onDone={endIntro} />}
      <div className="shell" data-settle={settle} aria-hidden={packetOpen || undefined}>
        <Header
          regime={state.regime}
          role={state.role}
          dispatch={dispatch}
          brandOpen={payoff ? 'payoff' : brandHover ? 'hover' : null}
          onBrandHover={setBrandHover}
          onReset={() => dispatch({ type: 'RESET' })}
          onExport={() => setPacketOpen(true)}
        />

        <div className="desk-band">
          <Conveyor blocks={blocks} telemetry={telemetry} head={ledger.entries[ledger.entries.length - 1]?.entry_hash ?? null} onSelect={(case_id) => dispatch({ type: 'LOAD_CASE', case_id })} />
        </div>

        <main className="desk-split">
          <div className="desk-flow">
            {controls}
            <FlowPanel
              graph={buildFlowGraph(v.f, state)}
              filter={filter}
              topInset={flowInset}
              selectedId={linkId}
              onSelect={(id) => setLinkSel({ case_id: state.case_id, id })}
            />
          </div>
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
            <Matrix caseId={state.case_id} columns={columns} selectedId={cellId} onSelectCell={(id) => setCellSel({ case_id: state.case_id, id })} />
          </div>
          {/* a grid sibling, not inside .desk-side: on desktop it opens a second row, so the flow keeps the closed-matrix height */}
          {cell && (
            <DetailBar
              col={columns.findIndex((c) => c.cells.some((x) => x.id === cell.id))}
              cell={cell}
              state={state}
              onAction={(steps: ReviewerAction[]) => steps.forEach((a) => dispatch(a))}
              onClose={() => setCellSel(null)}
            />
          )}
        </main>

        <AnalyticsRow f={v.f} s={state} blocks={blocks} onSelect={(case_id) => dispatch({ type: 'LOAD_CASE', case_id })} />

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
              {dockTab === 'export' && (
                <ExportPanel
                  v={v}
                  ledger={ledger}
                  chainOk={chainOk}
                  onPrint={() => {
                    setPrintPacket(true)
                    setPacketOpen(true)
                  }}
                />
              )}
            </div>
          </div>
          <div className="dock-right">
            <LedgerRail
              ledger={ledger}
              tampered={state.tampered}
              onVerify={() => ledger.verify()}
              onRestore={() => {
                ledger.restore()
                dispatch({ type: 'SET_TAMPERED', tampered: false })
              }}
            />
          </div>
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
      {/* Bottom-anchored so a refused click far down the page is seen; the reducer clears it on the next APPLIED action or case load. */}
      <div className="denial-slot" aria-live="polite" data-testid="denial-region">
        {d && d !== dismissed && (
          <div className="denial" data-testid="denial">
            <p>
              <span className="denial-code">{d.reason.replace(/_/g, ' ').toLowerCase()}</span>
              {d.message}
            </p>
            <button type="button" className="btn btn-quiet" data-testid="denial-dismiss" onClick={() => setDismissed(d)}>
              Dismiss
            </button>
          </div>
        )}
      </div>
      {packetOpen && (
        <ExamPacket
          v={v}
          ledger={ledger}
          autoPrint={printPacket}
          onClose={() => {
            setPacketOpen(false)
            setPrintPacket(false)
          }}
        />
      )}
    </>
  )
}
