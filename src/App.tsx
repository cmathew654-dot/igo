import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Action, AdapterMode, CaseId } from './types'
import { initialState, reducer } from './state/reducer'
import { CASES, CASE_ORDER } from './fixtures/cases'
import { mockAdapter } from './signal/mockAdapter'
import { BRAND } from './brand'
import { RULESET_VERSION } from './rules/statutes'
import { toDateInt } from './rules/calendar'
import { formatDateInt } from './format'
import { derive } from './ui/view'
import { useLedger } from './ui/useLedger'
import { Intro, shouldPlayIntro } from './ui/Intro'
import { Strip } from './ui/Strip'
import { CaseHeader, EventDelta, FlagsNotes, RuleBreakdown } from './ui/Evidence'
import { Clock, Drafts, Gates, Release, TrustedContact } from './ui/Decision'
import { AiBoundary, LedgerRail, Shortcuts, SignalPanel } from './ui/Audit'
import { ExamPacket } from './ui/ExamPacket'
import { prefersReducedMotion } from './ui/labels'

const ADAPTER_CYCLE: AdapterMode[] = ['ANOMALY', 'CLEAN', 'OFFLINE']
const SIGNAL_WAIT_CAP_MS = 600
const PAYOFF_MS = 2600

const typingTarget = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement ||
  (t instanceof HTMLInputElement && !['radio', 'checkbox', 'range', 'button'].includes(t.type)) ||
  (t instanceof HTMLElement && t.isContentEditable)

export default function App() {
  const [state, rawDispatch] = useReducer(reducer, 'C01' as CaseId, (id) => initialState(id, { at_utc: new Date().toISOString() }))
  const dispatch = useCallback((a: Action) => rawDispatch({ ...a, at_utc: new Date().toISOString() }), [])
  const v = derive(state)

  const [intro, setIntro] = useState(shouldPlayIntro)
  const [settle, setSettle] = useState(false)
  // The lift already revealed the workbench; settle only softens the hard cut of a skip.
  const endIntro = useCallback((skipped: boolean) => {
    setIntro(false)
    setSettle(skipped)
  }, [])

  const [tab, setTab] = useState<'decision' | 'audit'>('decision')
  const [packetOpen, setPacketOpen] = useState(false)
  const [brandHover, setBrandHover] = useState(false)
  const [payoff, setPayoff] = useState(false)
  const [dismissed, setDismissed] = useState<typeof state.last_denial>(null)

  const onTampered = useCallback(() => dispatch({ type: 'SET_TAMPERED', tampered: true }), [dispatch])
  const ledger = useLedger(state.log, onTampered)

  // Identity signal: re-request whenever the signal is cleared (case load, reset, adapter switch).
  // The wait is simulated from latency_ms (capped) so the in-flight state is visible; Offline fails closed after it.
  useEffect(() => {
    if (state.signal !== null) return
    let live = true
    let timer: number | undefined
    mockAdapter.request(CASES[state.case_id].signal_request, state.adapter_mode).then((response) => {
      const wait = prefersReducedMotion() ? 0 : Math.min(response.latency_ms, SIGNAL_WAIT_CAP_MS)
      timer = window.setTimeout(() => live && dispatch({ type: 'SIGNAL_RECEIVED', response }), wait)
    })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [state.signal, state.case_id, state.adapter_mode, dispatch])

  // Payoff: when the case turns CLEARED, the header wordmark opens once.
  const prevPosture = useRef(v.posture)
  useEffect(() => {
    if (v.posture === 'CLEARED' && prevPosture.current !== 'CLEARED' && !prefersReducedMotion()) {
      setPayoff(true)
      const t = window.setTimeout(() => setPayoff(false), PAYOFF_MS)
      prevPosture.current = v.posture
      return () => clearTimeout(t)
    }
    prevPosture.current = v.posture
  }, [v.posture])

  const verifyRef = useRef(ledger.verify)
  verifyRef.current = ledger.verify

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        setPacketOpen(false)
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

  const waiting = state.signal === null
  const d = state.last_denial

  return (
    <>
      {intro && <Intro onDone={endIntro} />}
      <div className="shell" data-settle={settle} aria-hidden={packetOpen || undefined}>
        <Strip
          v={v}
          dispatch={dispatch}
          brandOpen={payoff ? 'payoff' : brandHover ? 'hover' : null}
          onBrandHover={setBrandHover}
          onExam={() => setPacketOpen(true)}
        />


        <div className="panel-tabs" role="tablist" aria-label="Workbench panels">
          <button type="button" role="tab" aria-selected={tab === 'decision'} className="tab" data-testid="panel-tab-decision" onClick={() => setTab('decision')}>
            Decision and evidence
          </button>
          <button type="button" role="tab" aria-selected={tab === 'audit'} className="tab" data-testid="panel-tab-audit" onClick={() => setTab('audit')}>
            Integration and audit
          </button>
        </div>

        <main className="workbench" data-tab={tab}>
          <div className="col col-left">
            <CaseHeader v={v} />
            <EventDelta v={v} dispatch={dispatch} />
            <FlagsNotes v={v} />
            <RuleBreakdown v={v} />
            <div className="decide">
              <Gates v={v} dispatch={dispatch} />
              <Release v={v} dispatch={dispatch} head={ledger.head} />
            </div>
            <Clock v={v} dispatch={dispatch} />
            <TrustedContact v={v} dispatch={dispatch} />
            <Drafts v={v} />
          </div>
          <aside className="col col-right" aria-label="Integration and audit">
            <SignalPanel v={v} dispatch={dispatch} waiting={waiting} />
            <LedgerRail ledger={ledger} onVerify={() => ledger.verify()} />
            <AiBoundary />
            <Shortcuts />
          </aside>
        </main>

        <footer className="foot">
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
      {packetOpen &&<ExamPacket v={v} ledger={ledger} onClose={() => setPacketOpen(false)} />}
    </>
  )
}
