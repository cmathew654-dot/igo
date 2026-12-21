import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Action, AdapterMode, CaseId, CaseState, StampedAction } from './types'
import { initialState, reducer } from './state/reducer'
import { CASES, CASE_ORDER } from './fixtures/cases'
import { simIsoUtc } from './rules/calendar'
import { mockAdapter, signalFor } from './signal/mockAdapter'
import { derive } from './ui/view'
import { useLedger } from './ui/useLedger'
import { Intro, shouldPlayIntro } from './ui/Intro'
import { LedgerRail } from './ui/Audit'
import { ExamPacket } from './ui/ExamPacket'
import { LINEAR_TABS, LinearView, type LinearTab } from './ui/linear/LinearView'
import { Palette, type Command } from './ui/linear/Palette'
import { buildConveyor, buildFlowGraph, buildMatrix, buildTelemetry } from './desk/model'
import FlowPanel from './desk/flow/FlowPanel'
import type { FlowFilter } from './desk/flow/types'

const ADAPTER_CYCLE: AdapterMode[] = ['ANOMALY', 'CLEAN', 'OFFLINE']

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
      return { active: 'C01', cases: each((s) => initialState(s.case_id, { regime: s.regime, role: s.role, at_utc: a.at_utc })) }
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

  const [tab, setTab] = useState<LinearTab>('overview')
  const [dashOpen, setDashOpen] = useState<boolean>(true)
  const [paletteOpen, setPaletteOpen] = useState(false)

  const [intro, setIntro] = useState(shouldPlayIntro)
  const [settle, setSettle] = useState(false)
  const endIntro = useCallback((skipped: boolean) => {
    setIntro(false)
    setSettle(skipped)
  }, [])

  const [packetOpen, setPacketOpen] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const [dismissed, setDismissed] = useState<CaseState['last_denial']>(null)
  const [linkSel, setLinkSel] = useState<{ case_id: CaseId; id: string } | null>(null)
  const [filter, setFilter] = useState<FlowFilter>('all')
  const linkId = linkSel?.case_id === state.case_id ? linkSel.id : null

  const onTampered = useCallback(() => dispatch({ type: 'SET_TAMPERED', tampered: true }), [dispatch])
  const ledger = useLedger(state.log, onTampered)
  const broken = ledger.verdict && !ledger.verdict.ok ? ledger.verdict : null
  const chainOk = !state.tampered && !broken

  // Identity signal resolves deterministically with zero artificial latency delay.
  useEffect(() => {
    if (state.signal !== null) return
    let live = true
    mockAdapter.request(CASES[state.case_id].signal_request, state.adapter_mode).then((response) => {
      if (live) dispatch({ type: 'SIGNAL_RECEIVED', response })
    })
    return () => {
      live = false
    }
  }, [state.signal, state.case_id, state.adapter_mode, dispatch])

  const verifyRef = useRef(ledger.verify)
  verifyRef.current = ledger.verify

  const load = useCallback((case_id: CaseId) => {
    setDashOpen(false)
    dispatch({ type: 'LOAD_CASE', case_id })
  }, [dispatch])
  const step = (d: number) => load(CASE_ORDER[Math.min(Math.max(CASE_ORDER.indexOf(state.case_id) + d, 0), CASE_ORDER.length - 1)])
  const cycleSignal = () => dispatch({ type: 'SET_ADAPTER_MODE', mode: ADAPTER_CYCLE[(ADAPTER_CYCLE.indexOf(state.adapter_mode) + 1) % ADAPTER_CYCLE.length] })
  const keys = useRef({ step, cycleSignal })
  keys.current = { step, cycleSignal }

  useEffect(() => {
    if (!packetOpen && !paletteOpen && opener.current) {
      const target = opener.current
      opener.current = null
      requestAnimationFrame(() => target.focus())
    }
  }, [packetOpen, paletteOpen])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!packetOpen) {
          setPaletteOpen((o) => {
            if (!o) opener.current = document.activeElement as HTMLElement | null
            return !o
          })
        }
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        if (paletteOpen) setPaletteOpen(false)
        else if (packetOpen) setPacketOpen(false)
        return
      }
      if (typingTarget(e.target) || packetOpen || paletteOpen) return
      const k = e.key.toLowerCase()
      const n = Number(e.key)
      const inQueue = e.target instanceof Element && !!e.target.closest('[data-testid="linear-sidebar"]')
      if (n >= 1 && n <= CASE_ORDER.length) load(CASE_ORDER[n - 1])
      else if (k === 'd') setDashOpen(true)
      else if (k === 'j' || (e.key === 'ArrowDown' && inQueue)) keys.current.step(1)
      else if (k === 'k' || (e.key === 'ArrowUp' && inQueue)) keys.current.step(-1)
      else if (k === 'v') verifyRef.current()
      else if (k === 'e') {
        opener.current = document.activeElement as HTMLElement | null
        setPacketOpen(true)
      }
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, load, packetOpen, paletteOpen])

  const commands: Command[] = [
    { id: 'dashboard', label: 'Go to Dashboard', hint: 'D', run: () => setDashOpen(true) },
    ...CASE_ORDER.map((id, i) => ({ id: `case-${id}`, label: `Open ${id} · ${CASES[id].client.display_name}`, hint: String(i + 1), run: () => load(id) })),
    ...LINEAR_TABS.map(([id, label]) => ({
      id: `tab-${id}`,
      label: `Go to ${label}`,
      run: () => {
        setDashOpen(false)
        setTab(id)
      },
    })),
    { id: 'export', label: 'Export exam packet', hint: 'E', run: () => { if (!opener.current) opener.current = document.activeElement as HTMLElement | null; setPacketOpen(true) } },
    { id: 'verify', label: 'Verify audit ledger', hint: 'V', run: () => verifyRef.current() },
    { id: 'signal', label: 'Cycle identity check outcome', run: cycleSignal },
    { id: 'reset', label: 'Reset desk', run: () => { if (window.confirm('Erase all case activity logs and reset the desk?')) dispatch({ type: 'RESET' }) } },
  ]

  const columns = buildMatrix(v, chainOk)
  const states = Object.fromEntries(
    CASE_ORDER.map((id) => {
      const cur = desk.cases[id]
      if (cur?.signal) return [id, cur]
      const base = cur ?? initialState(id, { regime: state.regime, role: state.role })
      return [id, { ...base, signal: signalFor(CASES[id].signal_request, base.adapter_mode) }]
    }),
  ) as Record<CaseId, CaseState>

  const blocks = buildConveyor(
    CASE_ORDER.map((id) => ({ f: CASES[id], s: states[id] })),
    state.case_id,
  )
  const telemetry = buildTelemetry(v, { ok: chainOk, broken_seq: broken?.broken_seq })
  const d = state.last_denial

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

  return (
    <>
      {intro && <Intro onDone={endIntro} />}
      <LinearView
        v={v}
        state={state}
        states={states}
        dispatch={dispatch}
        blocks={blocks}
        telemetry={telemetry}
        columns={columns}
        tab={tab}
        dashOpen={dashOpen}
        onDashOpen={setDashOpen}
        onOpenCase={(id, targetTab) => {
          setDashOpen(false)
          if (targetTab) setTab(targetTab)
          dispatch({ type: 'LOAD_CASE', case_id: id })
        }}
        chainBrokenByCase={{ [state.case_id]: !chainOk }}
        onTab={(t) => {
          setDashOpen(false)
          setTab(t)
        }}
        settle={settle}
        hidden={packetOpen || paletteOpen}
        onExport={() => {
          opener.current = document.activeElement as HTMLElement | null
          setPacketOpen(true)
        }}
        onPalette={() => {
          opener.current = document.activeElement as HTMLElement | null
          setPaletteOpen(true)
        }}
        flow={linearFlow}
        ledgerRail={
          <LedgerRail
            ledger={ledger}
            tampered={state.tampered}
            onVerify={() => ledger.verify()}
            onRestore={() => {
              ledger.restore()
              dispatch({ type: 'SET_TAMPERED', tampered: false })
            }}
          />
        }
      />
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
          onClose={() => setPacketOpen(false)}
        />
      )}
    </>
  )
}
