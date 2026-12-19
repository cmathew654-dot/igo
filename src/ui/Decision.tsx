import { useEffect, useId, useState } from 'react'
import type { Agency, Obligation } from '../types'
import { formatDateInt, formatIsoPT } from '../format'
import { HOLIDAYS, addBusinessDays } from '../rules/calendar'
import { STATUTES } from '../rules/statutes'
import { RANK, isExpiredLocked } from '../state/selectors'
import { DEFAULT_RATIONALE as WHY } from '../state/reducer'
import { DRAFT_BANNER, DRAFT_KINDS, renderDraft, type DraftKind } from '../drafts/templates'
import { downloadText } from '../export/download'
import { Check, Dot, Section, type Tone } from './controls'
import { GATE_KIND_LABEL, STATUS_LABEL, bdLeft, roleLabel } from './labels'
import type { Dispatch, View } from './view'

const MAX_BD = 60
const pct = (bd: number) => `${(Math.min(Math.max(bd, 0), MAX_BD) / MAX_BD) * 100}%`
const shortDate = (d: number) => formatDateInt(d).split(' ').slice(1, 3).join(' ').replace(',', '')

// ---------------- Gates + release ----------------

export function Gates({ v, dispatch }: { v: View; dispatch: Dispatch }) {
  const { f, s } = v
  return (
    <Section id="gates" title="Requirements" meta={<span data-testid="gates-open">{v.openGates} of {f.gates.length} open</span>}>
      <ul className="gates">
        {f.gates.map((g) => {
          const c = s.gates_cleared[g.id]
          const short = RANK[s.role] < RANK[g.min_role]
          return (
            <li key={g.id}>
              <button
                type="button"
                className="gate"
                data-testid={`gate-${g.id}`}
                data-cleared={!!c}
                aria-pressed={!!c}
                disabled={!!c}
                onClick={() => dispatch({ type: 'CLEAR_GATE', gate_id: g.id, rationale: WHY.CLEAR_GATE })}
              >
                <Check on={!!c} />
                <span className="gate-label">{g.label}</span>
                <span className="gate-meta">
                  {c ? (
                    <>
                      Cleared by {roleLabel(c.by)} · Day {c.sim_bd}
                    </>
                  ) : (
                    <>
                      {GATE_KIND_LABEL[g.kind]} · min role {roleLabel(g.min_role)}
                      {short && <span className="warn-ink"> · needs a higher role</span>}
                    </>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

export function Release({ v, dispatch, head }: { v: View; dispatch: Dispatch; head: string | null }) {
  const { f, s, gate } = v
  const approved = s.log.find((e) => e.action === 'APPROVE_RELEASE' && e.outcome === 'APPLIED')
  return (
    <Section id="release" title="Release" className="release" meta={<span>{gate.allowed || s.released ? 'Unlocked' : `${gate.blockers.length} blocking`}</span>}>
      <div className="release-row">
        <button
          type="button"
          className="btn btn-release"
          data-testid="release-button"
          data-unlocked={gate.allowed && !s.released}
          disabled={!gate.allowed || s.released !== null}
          onClick={() => dispatch({ type: 'APPROVE_RELEASE', rationale: WHY.APPROVE_RELEASE })}
        >
          {f.release_label}
        </button>
        <p className="sign-rule">
          Signs: Registered Principal (Series 24) or the CCO. Dual control: the approver cannot be a role that cleared a gate on this case.
        </p>
      </div>
      {!s.released && gate.blockers.length > 0 && (
        <ul className="blockers" data-testid="blockers">
          {gate.blockers.map((b, i) => (
            <li key={i}>
              <Dot tone={b.reason === 'TAMPER_DETECTED' || b.reason === 'IDENTITY_SIGNAL_UNAVAILABLE' || b.reason === 'HOLD_EXPIRED_LOCKED' ? 'hold' : 'warn'} />
              <span>{b.message}</span>
              <span className="code">{b.reason}</span>
            </li>
          ))}
        </ul>
      )}
      {s.released && (
        <div className="seal" data-testid="seal" role="status">
          <span className="seal-word">In good order</span>
          <span className="seal-line">
            Case {f.id} · approved by {roleLabel(s.released.by)} · Day {s.released.sim_bd}
            {approved && <> · {formatIsoPT(approved.at_utc)}</>}
          </span>
          <span className="seal-hash mono">ledger head {head ? `${head.slice(0, 12)}…` : 'sealing…'}</span>
        </div>
      )}
    </Section>
  )
}

// ---------------- Statutory clock ----------------

function obligationTone(o: Obligation): Tone {
  if (o.status === 'EXPIRED') return 'hold'
  if (o.status === 'DUE_SOON') return 'warn'
  if (o.status === 'MET') return 'ok'
  if (o.status === 'OPEN') return 'ink'
  return 'muted'
}

function ObligationRow({ o, v }: { o: Obligation; v: View }) {
  const locked = o.status === 'EXPIRED' && o.id.endsWith('_expiry') && isExpiredLocked(v.s)
  const live = o.status === 'OPEN' || o.status === 'DUE_SOON' || o.status === 'EXPIRED'
  return (
    <li className="obl" data-status={locked ? 'EXPIRED_LOCKED' : o.status} data-testid={`obl-${o.id}`}>
      <Dot tone={obligationTone(o)} />
      <div className="obl-main">
        <p className="obl-label">{o.label}</p>
        <p className="obl-cite">{o.citation}</p>
      </div>
      <div className="obl-due">
        {o.due_bd === null ? (
          o.status === 'SUPPRESSED' && <span className="muted">No notice</span>
        ) : (
          <>
            <span>{o.unit === 'IMMEDIATE' ? 'Immediately · ' : ''}{v.dateOfBd(o.due_bd)}</span>
            <span className="muted">
              Day {o.due_bd}
              {live && <> · {bdLeft(o.due_bd, v.s.scrub_bd)}</>}
            </span>
          </>
        )}
      </div>
      <div className="obl-status">{locked ? 'Expired — locked · CCO escalation required' : STATUS_LABEL[o.status]}</div>
    </li>
  )
}

function Rail({ name, placed, expires, binding, both, v }: { name: string; placed: number; expires: number; binding: boolean; both: boolean; v: View }) {
  return (
    <div className="rail" data-binding={binding} data-testid={`rail-${name.startsWith('FINRA') ? 'finra' : 'ca'}`}>
      <div className="rail-head">
        <span className="rail-name">{name}</span>
        <span className="rail-tag">{binding ? 'Binding' : both ? 'Runs longer — not binding' : ''}</span>
        <span className="rail-end">
          Ends {v.dateOfBd(expires)} · Day {expires}
        </span>
      </div>
      <div className="rail-track">
        <span className="rail-fill" style={{ left: pct(placed), width: `calc(${pct(expires)} - ${pct(placed)})` }} />
        <span className="rail-cursor" style={{ left: pct(v.s.scrub_bd) }} />
      </div>
    </div>
  )
}

export function Clock({ v, dispatch }: { v: View; dispatch: Dispatch }) {
  const { s, rails, obligations } = v
  const h = s.hold
  const placed = h.stage !== 'NONE' && h.placed_bd !== null
  const both = rails.finra && rails.ca
  const ticks = HOLIDAYS.flatMap((hol) => {
    for (let bd = 0; bd < MAX_BD; bd++) {
      const a = addBusinessDays(v.day0.day0, bd)
      const b = addBusinessDays(v.day0.day0, bd + 1)
      if (hol.date > a && hol.date < b && hol.nyse) return [{ bd: bd + 0.5, label: shortDate(hol.date), name: hol.name }]
    }
    return []
  })
  const finraObl = obligations.filter((o) => o.rule_id === 'FINRA_2165')
  const caObl = obligations.filter((o) => o.rule_id === 'CA_WIC_15630_2')
  const finraLonger = h.finra_expires_bd !== null && h.ca_expires_bd !== null && h.finra_expires_bd > h.ca_expires_bd
  const caMax = STATUTES.CA_WIC_15630_2.params.agency_ext_max_bd
  const noteWarn = finraLonger && h.ca_expires_bd! - s.scrub_bd <= 2
  const scrub = (bd: number) => dispatch({ type: 'SCRUB_TO', bd: Math.min(Math.max(bd, 0), MAX_BD) })
  const agencies: Agency[] = ['APS', 'LAW_ENFORCEMENT', 'DFPI']
  const extSub = both ? <span className="btn-sub">Moves the FINRA clock only</span> : null
  const caExtButton = rails.ca && (
    <button type="button" className="btn" data-testid="btn-ca-ext" onClick={() => dispatch({ type: 'LOG_CA_AGENCY_EXTENSION_REQUEST', agency: 'APS', rationale: WHY.LOG_CA_AGENCY_EXTENSION_REQUEST })}>
      Log agency extension request → {caMax} bd
      <span className="btn-sub">{s.ca_extension_requested_by ? `Requested by ${s.ca_extension_requested_by}` : 'APS, law enforcement or the DFPI asks'}</span>
    </button>
  )

  return (
    <Section id="clock" title="Statutory clock" meta={<span>Day 0 = {formatDateInt(v.day0.day0)}</span>}>
      <div className="scrubber">
        <div className="scrub-read">
          <span className="scrub-day" data-testid="sim-day">
            Day {s.scrub_bd}
          </span>
          <span className="muted">{v.dateOfBd(s.scrub_bd)}</span>
        </div>
        <div className="scrub-ctl">
          <button type="button" className="btn btn-icon" aria-label="Back one business day" data-testid="scrub-prev" onClick={() => scrub(s.scrub_bd - 1)}>
            −1
          </button>
          <div className="scrub-range">
            <label className="sr-only" htmlFor="scrubber">
              Simulated business day
            </label>
            <input
              id="scrubber"
              type="range"
              min={0}
              max={MAX_BD}
              step={1}
              value={s.scrub_bd}
              data-testid="scrubber"
              aria-valuetext={`Day ${s.scrub_bd}, ${v.dateOfBd(s.scrub_bd)}`}
              onChange={(e) => scrub(Number(e.target.value))}
            />
            <div className="axis" aria-hidden="true">
              {ticks.map((t) => (
                <span key={t.label} className="tick-h" style={{ left: pct(t.bd) }} title={t.name}>
                  <span className="tick-l">{t.label}</span>
                </span>
              ))}
              <span className="axis-end" style={{ left: 0 }}>0</span>
              <span className="axis-end" style={{ left: '100%' }}>{MAX_BD}</span>
            </div>
          </div>
          <button type="button" className="btn btn-icon" aria-label="Forward one business day" data-testid="scrub-next" onClick={() => scrub(s.scrub_bd + 1)}>
            +1
          </button>
        </div>
        {ticks.length > 0 && (
          <p className="muted small">
            Market holidays inside the window are skipped: {ticks.map((t) => `${t.label} ${t.name}`).join(' · ')}.
          </p>
        )}
      </div>

      {obligations.length === 0 ? (
        <p className="empty">No statutory hold clock applies to this case class. Firm procedure governs; the requirements and the identity signal decide release.</p>
      ) : (
        <>
          {placed ? (
            <div className="rails">
              {h.finra_expires_bd !== null && (
                <Rail name="FINRA 2165 hold" placed={h.placed_bd!} expires={h.finra_expires_bd} binding={h.finra_expires_bd === h.expires_bd} both={both} v={v} />
              )}
              {h.ca_expires_bd !== null && (
                <Rail name="CA § 15630.2 delay" placed={h.placed_bd!} expires={h.ca_expires_bd} binding={h.ca_expires_bd === h.expires_bd} both={both} v={v} />
              )}
            </div>
          ) : (
            <p className="empty">The clocks start when a principal places the hold.</p>
          )}
          <div className={`obl-cols ${finraObl.length && caObl.length ? 'two' : ''}`}>
            {finraObl.length > 0 && (
              <div>
                <h3 className="sub">FINRA</h3>
                <ul className="obls">{finraObl.map((o) => <ObligationRow key={o.id} o={o} v={v} />)}</ul>
              </div>
            )}
            {caObl.length > 0 && (
              <div>
                <h3 className="sub">California</h3>
                <ul className="obls">{caObl.map((o) => <ObligationRow key={o.id} o={o} v={v} />)}</ul>
              </div>
            )}
          </div>
        </>
      )}

      {obligations.length > 0 && (<>
      <h3 className="sub sub-gap">Hold controls</h3>
      <div className="controls">
        <button type="button" className="btn" data-testid="btn-place-hold" onClick={() => dispatch({ type: 'PLACE_HOLD', rationale: WHY.PLACE_HOLD })}>
          Place hold
          <span className="btn-sub">{placed ? `Placed Day ${h.placed_bd}` : 'Principal or CCO'}</span>
        </button>
        <button type="button" className="btn" data-testid="btn-notify-parties" onClick={() => dispatch({ type: 'NOTIFY_AUTHORIZED_PARTIES', rationale: WHY.NOTIFY_AUTHORIZED_PARTIES })}>
          Notify authorized parties
          <span className="btn-sub">{s.parties_notified_bd !== null ? `Sent Day ${s.parties_notified_bd}` : 'Within 2 bd of the hold'}</span>
        </button>
        {v.f.trusted_contact && (
          <button type="button" className="btn" data-testid="btn-notify-tc" onClick={() => dispatch({ type: 'NOTIFY_TRUSTED_CONTACT', rationale: WHY.NOTIFY_TRUSTED_CONTACT })}>
            Notify Trusted Contact
            <span className="btn-sub">{s.tc.status === 'PENDING' ? v.f.trusted_contact.name : s.tc.status === 'NOTIFIED' ? `Notified Day ${s.tc.sim_bd}` : 'Suppressed'}</span>
          </button>
        )}
        <button
          type="button"
          className="btn"
          data-testid="btn-notify-agencies"
          onClick={() => agencies.forEach((agency) => dispatch({ type: 'LOG_AGENCY_REPORT', agency, rationale: WHY.LOG_AGENCY_REPORT }))}
        >
          Notify APS · law enforcement · DFPI
          <span className="btn-sub">{s.agency_reports.length ? `${s.agency_reports.length} reports logged` : 'Logs three reports'}</span>
        </button>
        {rails.ca && (
          <button type="button" className="btn" data-testid="btn-written-report" onClick={() => dispatch({ type: 'FILE_WRITTEN_REPORT', rationale: WHY.FILE_WRITTEN_REPORT })}>
            File written report (CA)
            <span className="btn-sub">{s.written_report_filed_bd !== null ? `Filed Day ${s.written_report_filed_bd}` : '§ 15630.2(b)(1)'}</span>
          </button>
        )}
        {rails.finra && (
          <button type="button" className="btn" data-testid="btn-extend-10" onClick={() => dispatch({ type: 'EXTEND_INTERNAL_REVIEW', rationale: WHY.EXTEND_INTERNAL_REVIEW })}>
            Apply +10d internal review
            {extSub}
          </button>
        )}
        {rails.finra && (
          <button
            type="button"
            className="btn"
            data-testid="btn-agency-30"
            onClick={() => {
              dispatch({ type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: WHY.LOG_AGENCY_REPORT })
              dispatch({ type: 'EXTEND_AGENCY_REPORTED', rationale: WHY.EXTEND_AGENCY_REPORTED })
            }}
          >
            Log APS/DFPI report (+30d)
            {extSub}
          </button>
        )}
        {!finraLonger && caExtButton}
        <button type="button" className="btn" data-testid="btn-cco-escalate" onClick={() => dispatch({ type: 'CCO_ESCALATE', rationale: WHY.CCO_ESCALATE })}>
          CCO escalate
          <span className="btn-sub">{s.cco_escalated_bd !== null ? `Escalated Day ${s.cco_escalated_bd}` : 'CCO only'}</span>
        </button>
      </div>
      {finraLonger && (
        <div className="binding-note" data-warn={noteWarn} data-testid="binding-note">
          <p>
            FINRA hold runs to {v.dateOfBd(h.finra_expires_bd!)} (Day {h.finra_expires_bd}). California's delay still ends {v.dateOfBd(h.ca_expires_bd!)} (Day{' '}
            {h.ca_expires_bd}) — the earlier clock binds. Only APS, law enforcement or the DFPI can extend it (to Day {h.placed_bd! + caMax}), or a court.
          </p>
          {caExtButton}
        </div>
      )}
      </>)}
    </Section>
  )
}

// ---------------- Trusted Contact ----------------

const MIN_RATIONALE = 20

export function TrustedContact({ v, dispatch }: { v: View; dispatch: Dispatch }) {
  const { f, s } = v
  const [suspect, setSuspect] = useState(false)
  const [text, setText] = useState('')
  const id = useId()
  useEffect(() => {
    setSuspect(false)
    setText('')
  }, [s.case_id, s.log[0].at_utc])

  const tc = f.trusted_contact
  if (!tc)
    return (
      <Section id="tc" title="Trusted Contact">
        <p className="empty">No Trusted Contact on file for this client. FINRA 4512 asks for reasonable efforts to obtain one; it does not block servicing.</p>
      </Section>
    )
  const n = text.trim().length
  return (
    <Section id="tc" title="Trusted Contact" meta={<span data-testid="tc-status">{s.tc.status === 'PENDING' ? 'Notice pending' : s.tc.status === 'NOTIFIED' ? 'Notified' : 'Notice suppressed'}</span>}>
      <p className="tc-who">
        <strong>{tc.name}</strong> · {tc.relationship} · on file since {tc.on_file_year}
      </p>
      {s.tc.status === 'SUPPRESSED' ? (
        <div className="suppressed" data-testid="tc-suppressed">
          <p>
            Notice to {tc.name} is suppressed under FINRA Rule 2165(b)(1)(B): the Trusted Contact is reasonably believed to be involved. Agency reporting and the California written report
            escalate to immediate.
          </p>
          <p className="muted">
            Rationale by {roleLabel(s.tc.by!)} · Day {s.tc.sim_bd}: “{s.tc.rationale}”
          </p>
        </div>
      ) : s.tc.status === 'NOTIFIED' ? (
        <p className="muted">Notified on Day {s.tc.sim_bd} by {roleLabel(s.tc.by!)}.</p>
      ) : (
        <>
          <label className="switch" data-testid="tc-toggle">
            <input type="checkbox" checked={suspect} onChange={(e) => setSuspect(e.target.checked)} />
            <span>Mark Trusted Contact as suspected exploiter</span>
          </label>
          {suspect && (
            <form
              className="rationale"
              onSubmit={(e) => {
                e.preventDefault()
                dispatch({ type: 'SUPPRESS_TC_NOTICE', rationale: text })
              }}
            >
              <div className="rationale-head">
                <label htmlFor={id}>Rationale for suppressing the notice (firm WSP)</label>
                <span className="count" data-testid="tc-count" data-ok={n >= MIN_RATIONALE}>
                  {n} / {MIN_RATIONALE} min
                </span>
              </div>
              <textarea id={id} rows={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="tc-rationale" />
              <div className="rationale-foot">
                <span className="pii">Synthetic demo only — do not enter real client PII.</span>
                <button type="submit" className="btn" data-testid="tc-submit">
                  Suppress notice
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </Section>
  )
}

// ---------------- Drafts ----------------

const DRAFT_TAB: Record<DraftKind, string> = {
  CLIENT_HOLD_NOTICE: 'Client notice',
  TC_CALL_SCRIPT: 'TC call script',
  COMPLIANCE_MEMO: 'Compliance memo',
  WRITTEN_REPORT_WORKSHEET: 'Written report (CA)',
}

export function Drafts({ v }: { v: View }) {
  const [kind, setKind] = useState<DraftKind>(DRAFT_KINDS[0])
  const [copied, setCopied] = useState(false)
  const draft = renderDraft(kind, v.draftCtx)
  const body = draft.body.startsWith(draft.banner) ? draft.body.slice(draft.banner.length).trimStart() : draft.body
  return (
    <Section id="drafts" title="Drafts" meta={<span>Copy or download only · nothing is sent</span>}>
      <div className="tabs draft-tabs" role="tablist" aria-label="Draft documents">
        {DRAFT_KINDS.map((k) => {
          const d = renderDraft(k, v.draftCtx)
          return (
            // short label on the tab; the full title heads the panel
            <button
              key={k}
              type="button"
              role="tab"
              id={`draft-tab-${k}`}
              aria-selected={k === kind}
              aria-controls="draft-panel"
              className="tab"
              data-applicable={d.applicable}
              data-testid={`draft-tab-${k}`}
              onClick={() => {
                setKind(k)
                setCopied(false)
              }}
            >
              {DRAFT_TAB[k]}
            </button>
          )
        })}
      </div>
      <div className="draft" id="draft-panel" role="tabpanel" aria-labelledby={`draft-tab-${kind}`} data-testid="draft-panel">
        <h3 className="draft-title">{draft.title}</h3>
        <p className="draft-banner" data-testid="draft-banner">
          {DRAFT_BANNER}
        </p>
        {draft.applicable ? <pre className="draft-body">{body}</pre> : <p className="empty">Not applicable: {draft.not_applicable_reason}</p>}
        <div className="draft-actions">
          <button
            type="button"
            className="btn"
            data-testid="draft-copy"
            onClick={() => navigator.clipboard?.writeText(draft.body).then(() => setCopied(true), () => setCopied(false))}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="btn" data-testid="draft-download" onClick={() => downloadText(`${v.f.id}-${kind.toLowerCase()}.txt`, 'text/plain', draft.body)}>
            Download .txt
          </button>
        </div>
      </div>
    </Section>
  )
}
