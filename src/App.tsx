import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Action, AdapterMode, CaseId, CaseState, ReviewerAction, StampedAction } from './types'
import { initialState, reducer } from './state/reducer'
import { CASES, CASE_ORDER } from './fixtures/cases'
import { simIsoUtc } from './rules/calendar'
import { mockAdapter } from './signal/mockAdapter'
import { derive } from './ui/view'
import { useLedger } from './ui/useLedger'
import { Intro, shouldPlayIntro } from './ui/Intro'
import { LedgerRail } from './ui/Audit'
import { ExamPacket } from './ui/ExamPacket'
import { prefersReducedMotion } from './ui/labels'
import { CockpitView } from './ui/CockpitView'
import { LINEAR_TABS, LinearView, ModeToggle, type LinearTab, type Mode } from './ui/linear/LinearView'
import { Palette, type Command } from './ui/linear/Palette'
import { buildConveyor, buildFlowGraph, buildMatrix, buildTelemetry } from './desk/model'
import { Matrix } from './desk/Matrix'
import { DetailBar } from './desk/DetailBar'
import { FlowControls, MAX_SCRUB_BD } from './desk/FlowControls'
import FlowPanel from './desk/flow/FlowPanel'
import type { FlowFilter } from './desk/flow/types'

const ADAPTER_CYCLE: AdapterMode[] = ['ANOMALY', 'CLEAN', 'OFFLINE']
const PAYOFF_MS = 2600

const typingTarget = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement ||
  (t instanceof HTMLInputElement && !['radio', 'checkbox', 'range', 'button'].includes(t.type)) ||
  (t instanceof HTMLElement && t.isContentEditable)

/** `?mode=cockpit` opens the cockpit; anything else is the linear workbench. index.html sets data-mode from the same rule. */
const readMode = (): Mode => (new URLSearchParams(window.location.search).get('mode') === 'cockpit' ? 'cockpit' : 'linear')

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
    cases: { C01: initialState('C01', { at_utc: simIsoUtc(CASES.C01, 0) }) },
  }))
  const deskRef = useRef(desk)
  deskRef.current = desk
  const dispatch = useCallback((a: Action) => {
    const cur = deskRef.current
    const targetId = a.type === 'LOAD_CASE' ? a.case_id : cur.active
    const bd = a.type === 'LOAD_CASE' ? (cur.cases[a.case_id]?.scrub_bd ?? 0) : a.type === 'RESET' ? 0 : cur.cases[cur.active]!.scrub_bd
    rawDispatch({ ...a, at_utc: simIsoUtc(CASES[targetId], bd) })
  }, [])
  const state = desk.cases[desk.active]!
  const v = derive(state)

  // Both views read the same desk, ledger and selections: switching modes only swaps the layout.
  const [mode, setModeState] = useState<Mode>(readMode)
  const setMode = useCallback((m: Mode) => {
    setModeState(m)
    // set before React commits the new view, so it never paints a frame under the old tokens
    document.documentElement.dataset.mode = m
    const q = new URLSearchParams(window.location.search)
    q.set('mode', m)
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${q}${window.location.hash}`)
  }, [])
  const [tab, setTab] = useState<LinearTab>('overview')
  const [paletteOpen, setPaletteOpen] = useState(false)

  const [intro, setIntro] = useState(shouldPlayIntro)
  const [settle, setSettle] = useState(false)
  // The lift already revealed the desk; settle only softens the hard cut of a skip.
  const endIntro = useCallback((skipped: boolean) => {
    setIntro(false)
    setSettle(skipped)
  }, [])

  const [packetOpen, setPacketOpen] = useState(false)
  const [printPacket, setPrintPacket] = useState(false)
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

  const load = useCallback((case_id: CaseId) => dispatch({ type: 'LOAD_CASE', case_id }), [dispatch])
  const step = (d: number) => load(CASE_ORDER[Math.min(Math.max(CASE_ORDER.indexOf(state.case_id) + d, 0), CASE_ORDER.length - 1)])
  const cycleSignal = () => dispatch({ type: 'SET_ADAPTER_MODE', mode: ADAPTER_CYCLE[(ADAPTER_CYCLE.indexOf(state.adapter_mode) + 1) % ADAPTER_CYCLE.length] })
  const toggleMode = () => setMode(mode === 'linear' ? 'cockpit' : 'linear')
  const keys = useRef({ step, cycleSignal, toggleMode })
  keys.current = { step, cycleSignal, toggleMode }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Cmd/Ctrl+K before the modifier bail-out below
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!packetOpen) setPaletteOpen((o) => !o)
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        if (paletteOpen) setPaletteOpen(false)
        else if (packetOpen) setPacketOpen(false)
        else setCellSel(null)
        return
      }
      if (typingTarget(e.target) || packetOpen || paletteOpen) return
      const k = e.key.toLowerCase()
      const n = Number(e.key)
      const inQueue = e.target instanceof Element && !!e.target.closest('[data-testid="linear-sidebar"], .desk-conveyor')
      if (n >= 1 && n <= CASE_ORDER.length) load(CASE_ORDER[n - 1])
      else if (k === 'j' || (e.key === 'ArrowDown' && inQueue)) keys.current.step(1)
      else if (k === 'k' || (e.key === 'ArrowUp' && inQueue)) keys.current.step(-1)
      else if (k === 'v') verifyRef.current()
      else if (k === 'e') setPacketOpen(true)
      else if (k === 'm') keys.current.toggleMode()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, load, packetOpen, paletteOpen])

  const commands: Command[] = [
    ...CASE_ORDER.map((id, i) => ({ id: `case-${id}`, label: `Open ${id} · ${CASES[id].client.display_name}`, hint: String(i + 1), run: () => load(id) })),
    ...LINEAR_TABS.map(([id, label]) => ({
      id: `tab-${id}`,
      label: `Go to ${label}`,
      run: () => {
        setMode('linear')
        setTab(id)
      },
    })),
    { id: 'mode', label: mode === 'linear' ? 'Switch to Cockpit' : 'Switch to Linear', hint: 'M', run: toggleMode },
    { id: 'export', label: 'Export exam packet', hint: 'E', run: () => setPacketOpen(true) },
    { id: 'verify', label: 'Verify audit ledger', hint: 'V', run: () => verifyRef.current() },
    { id: 'signal', label: 'Cycle identity provider', run: cycleSignal },
    { id: 'reset', label: 'Reset desk', run: () => { if (window.confirm('Erase all case activity logs and reset the desk?')) dispatch({ type: 'RESET' }) } },
  ]

  const columns = buildMatrix(v, chainOk)
  const cell = cellId ? (columns.flatMap((c) => c.cells).find((c) => c.id === cellId) ?? null) : null
  const states = Object.fromEntries(CASE_ORDER.map((id) => [id, desk.cases[id] ?? initialState(id, { regime: state.regime, role: state.role })])) as Record<CaseId, CaseState>
  const blocks = buildConveyor(
    CASE_ORDER.map((id) => ({ f: CASES[id], s: states[id] })),
    state.case_id,
  )
  const telemetry = buildTelemetry(v, { ok: chainOk, broken_seq: broken?.broken_seq })
  const d = state.last_denial

  // Pieces both views mount verbatim.
  const linearFlow = (
    <div className="lin-flow-only" data-testid="linear-flow">
      <div className="lin-flow-bar">
        <span className="lin-h-meta">Transfer &amp; notification path for {v.f.client.display_name}</span>
        <div className="lin-seg-inline" role="group" aria-label="Flow links">
          {(['all', 'anomalies'] as const).map((k) => (
            <button key={k} type="button" className="mode-opt" aria-pressed={filter === k} data-testid={`filter-${k}`} onClick={() => setFilter(k)}>
              {k === 'all' ? 'All links' : 'Flagged only'}
            </button>
          ))}
        </div>
      </div>
      <div className="desk-flow lin-flow">
        <FlowPanel
          graph={buildFlowGraph(v.f, state)}
          filter={filter}
          topInset={0}
          selectedId={linkId}
          onSelect={(id) => setLinkSel({ case_id: state.case_id, id })}
        />
      </div>
    </div>
  )
  const shared = {
    v,
    state,
    dispatch,
    blocks,
    telemetry,
    brandOpen: payoff ? ('payoff' as const) : brandHover ? ('hover' as const) : null,
    onBrandHover: setBrandHover,
    settle,
    hidden: packetOpen,
    onExport: () => setPacketOpen(true),
    flow: (
      <>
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
        <FlowPanel
          graph={buildFlowGraph(v.f, state)}
          filter={filter}
          topInset={flowInset}
          selectedId={linkId}
          onSelect={(id) => setLinkSel({ case_id: state.case_id, id })}
        />
      </>
    ),
    matrix: <Matrix caseId={state.case_id} columns={columns} selectedId={cellId} onSelectCell={(id) => setCellSel({ case_id: state.case_id, id })} />,
    detail: cell && (
      <DetailBar
        col={columns.findIndex((c) => c.cells.some((x) => x.id === cell.id))}
        cell={cell}
        state={state}
        onAction={(steps: ReviewerAction[]) => steps.forEach((a) => dispatch(a))}
        onClose={() => setCellSel(null)}
      />
    ),
    ledgerRail: (
      <LedgerRail
        ledger={ledger}
        tampered={state.tampered}
        onVerify={() => ledger.verify()}
        onRestore={() => {
          ledger.restore()
          dispatch({ type: 'SET_TAMPERED', tampered: false })
        }}
      />
    ),
  }

  return (
    <>
      {intro && <Intro onDone={endIntro} />}
      {mode === 'cockpit' ? (
        <CockpitView
          {...shared}
          modeToggle={<ModeToggle mode={mode} onMode={setMode} />}
          ledger={ledger}
          chainOk={chainOk}
          onPrint={() => {
            setPrintPacket(true)
            setPacketOpen(true)
          }}
        />
      ) : (
        <LinearView
          {...shared}
          flow={linearFlow}
          columns={columns}
          states={states}
          tab={tab}
          onTab={setTab}
          onPalette={() => setPaletteOpen(true)}
          cellSel={cellId ? { case_id: state.case_id, id: cellId } : null}
          onPickCell={(case_id, id) => {
            if (case_id !== state.case_id) load(case_id)
            setCellSel({ case_id, id })
          }}
        />
      )}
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
      {paletteOpen && <Palette commands={commands} onClose={() => setPaletteOpen(false)} />}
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
