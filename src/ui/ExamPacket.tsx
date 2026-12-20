import { useEffect, useRef, useState } from 'react'
import type { ChainVerdict } from '../types'
import { buildExamPacket, ledgerToCsv, packetToJson, type ExamPacket as Packet } from '../export/packet'
import { downloadText } from '../export/download'
import { verifyChain } from '../ledger/chain'
import { Check } from './controls'
import { APPLIES_TO_LABEL, CASE_CLASS_LABEL, HOLD_STAGE_LABEL, REGIMES, STATUS_LABEL, TC_STATUS_LABEL, prefersReducedMotion, roleLabel } from './labels'
import type { Ledger } from './useLedger'
import type { View } from './view'

const STEPS = ['Cover', 'Rule matrix', 'Statutory timeline', 'Approvals', 'SHA-256 digest']
const STEP_MS = 140
let assembledOnce = false

/** The dock's Exam Export tab: packet summary plus the drawer's downloads, run from the same src/export functions. */
export function ExportPanel({ v, ledger, chainOk, onPrint }: { v: View; ledger: Ledger; chainOk: boolean; onPrint: () => void }) {
  const head = ledger.entries[ledger.entries.length - 1]?.entry_hash ?? null
  const typed = ledger.entries.filter((e) => e.detail.rationale_source === 'TYPED').length
  const reasoned = ledger.entries.filter((e) => typeof e.detail.rationale_source === 'string').length
  // one line per STEPS entry, in the same order
  const contents = [
    `${v.f.client.display_name} · ${v.f.title}`,
    `${v.determinations.filter((d) => d.applies).length} of ${v.determinations.length} rules apply`,
    `${v.obligations.length} statutory obligations tracked`,
    `${reasoned} reviewer action${reasoned === 1 ? '' : 's'} with a recorded reason`,
    head ? `chain head ${head.slice(0, 8)}` : 'empty ledger',
  ]
  const downloadJson = () =>
    verifyChain(ledger.entries).then((verdict) =>
      downloadText(`igo-exam-packet-${v.f.id}.json`, 'application/json', packetToJson(buildExamPacket({ ...v.draftCtx, ledger: ledger.entries, verdict, generated_at_utc: new Date().toISOString() }))),
    )
  return (
    <section className="sec export-panel" aria-labelledby="export-h" data-testid="export-panel">
      <header className="sec-head">
        <h2 id="export-h">Exam export</h2>
        <div className="sec-meta">Built in this browser · nothing is uploaded</div>
      </header>
      <p className="export-summary">
        One packet for case {v.f.id}, assembled from the live desk state when you export.
      </p>
      <dl className="export-facts">
        <div>
          <dt>Ledger</dt>
          <dd>{ledger.entries.length} entries</dd>
        </div>
        <div>
          <dt>Head</dt>
          <dd className="mono">{head ? head.slice(0, 8) : '—'}</dd>
        </div>
        <div>
          <dt>Chain</dt>
          <dd data-tone={chainOk ? 'ok' : 'danger'}>{chainOk ? 'VALID' : 'BROKEN'}</dd>
        </div>
        <div>
          <dt>Typed reasons</dt>
          <dd>{typed}</dd>
        </div>
      </dl>
      <ol className="export-contents" aria-label="Packet contents">
        {STEPS.map((label, i) => (
          <li key={label}>
            <span className="export-step">{label}</span>
            <span className="muted">{contents[i]}</span>
          </li>
        ))}
      </ol>
      <div className="export-actions">
        <button type="button" className="btn" data-testid="export-print" onClick={onPrint}>
          Print packet
        </button>
        <button type="button" className="btn" data-testid="export-json" onClick={downloadJson}>
          Download JSON
        </button>
        <button type="button" className="btn" data-testid="export-csv" onClick={() => downloadText(`igo-ledger-${v.f.id}.csv`, 'text/csv', ledgerToCsv(ledger.entries))}>
          Download CSV ledger
        </button>
      </div>
    </section>
  )
}

const ACTION_TEXT: Record<string, string> = {
  PLACE_HOLD: 'Hold placed',
  CLEAR_GATE: 'Requirement cleared',
  EXTEND_INTERNAL_REVIEW: 'Internal extension (+10 bd)',
  EXTEND_AGENCY_REPORTED: 'Agency extension (+30 bd)',
  SUPPRESS_TC_NOTICE: 'Trusted contact notice withheld',
  CCO_ESCALATE: 'Escalated to CCO',
  REJECT_REQUEST: 'Rejected / exception taken',
  APPROVE_RELEASE: 'Approved',
}

export function ExamPacket({ v, ledger, onClose, autoPrint = false }: { v: View; ledger: Ledger; onClose: () => void; autoPrint?: boolean }) {
  const [verdict, setVerdict] = useState<ChainVerdict | null>(null)
  const [generatedAt] = useState(() => new Date().toISOString())
  const instant = assembledOnce || prefersReducedMotion()
  const [step, setStep] = useState(instant ? STEPS.length : 0)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    verifyChain(ledger.entries).then(setVerdict)
    if (instant) return
    const timers = STEPS.map((_, i) => window.setTimeout(() => setStep(i + 1), (i + 1) * STEP_MS))
    assembledOnce = true
    return () => timers.forEach(clearTimeout)
    // snapshot at open; the packet does not live-update underneath the reviewer
  }, [])

  const ready = verdict !== null && step >= STEPS.length
  const packet: Packet | null = verdict ? buildExamPacket({ ...v.draftCtx, ledger: ledger.entries, verdict, generated_at_utc: generatedAt }) : null
  // print prints only this drawer (see @media print), so the dock's Print opens it and prints once it has assembled
  useEffect(() => {
    if (ready && autoPrint) window.print()
  }, [ready, autoPrint])

  return (
    <div className="packet-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="packet" role="dialog" aria-modal="true" aria-labelledby="packet-h" data-testid="exam-packet">
        <header className="packet-head">
          <h2 id="packet-h">Exam packet · Case {v.f.id}</h2>
          <div className="packet-actions">
            <button type="button" className="btn" data-testid="packet-print" disabled={!ready} onClick={() => window.print()}>
              Print
            </button>
            <button
              type="button"
              className="btn"
              data-testid="packet-download-json"
              disabled={!ready}
              onClick={() => packet && downloadText(`igo-exam-packet-${v.f.id}.json`, 'application/json', packetToJson(packet))}
            >
              Download JSON
            </button>
            <button
              type="button"
              className="btn"
              data-testid="packet-download-csv"
              disabled={!ready}
              onClick={() => downloadText(`igo-ledger-${v.f.id}.csv`, 'text/csv', ledgerToCsv(ledger.entries))}
            >
              Download CSV ledger
            </button>
            <button type="button" className="btn btn-quiet" ref={closeRef} data-testid="packet-close" onClick={onClose}>
              Close <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        {!ready || !packet ? (
          <ol className="assembling" aria-live="polite" data-testid="packet-assembling">
            {STEPS.map((label, i) => (
              <li key={label} data-done={i < step}>
                <Check on={i < step} />
                {label}
              </li>
            ))}
          </ol>
        ) : (
          <article className="packet-body" data-testid="packet-body">
            <section>
              <h3>Cover</h3>
              <dl className="kv">
                <dt>Product</dt>
                <dd>{packet.cover.product}</dd>
                <dt>Case</dt>
                <dd>
                  {packet.cover.case_id} · {packet.cover.case_title} · {packet.cover.client_display_name}
                </dd>
                <dt>Case class</dt>
                <dd>{CASE_CLASS_LABEL[v.cls]}</dd>
                <dt>Firm regime</dt>
                <dd>{REGIMES.find((r) => r.value === v.s.regime)!.long}</dd>
                <dt>Status</dt>
                <dd>{HOLD_STAGE_LABEL[packet.cover.status.hold_stage]} · {packet.cover.status.released ? 'approved' : 'not approved'} · Trusted Contact {TC_STATUS_LABEL[packet.cover.status.tc_status]}{packet.cover.status.tampered && ' · ledger tampered'}</dd>
                <dt>Generated</dt>
                <dd>{packet.cover.generated_at_pt}</dd>
              </dl>
            </section>

            <section>
              <h3>Rule matrix</h3>
              <table className="ptable">
                <thead>
                  <tr>
                    <th scope="col">Citation</th>
                    <th scope="col">Version</th>
                    <th scope="col">Applies to</th>
                  </tr>
                </thead>
                <tbody>
                  {packet.rule_matrix.map((r) => (
                    <tr key={r.citation}>
                      <td>{r.citation}</td>
                      <td className="nowrap">{r.version}</td>
                      <td>{r.applies_to.map((a) => APPLIES_TO_LABEL[a] ?? a).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section>
              <h3>Statutory timeline</h3>
              {packet.statutory_timeline.length === 0 ? (
                <p className="muted">No statutory clock for this case class.</p>
              ) : (
                <table className="ptable">
                  <thead>
                    <tr>
                      <th scope="col">Obligation</th>
                      <th scope="col">Due</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {packet.statutory_timeline.map((o) => (
                      <tr key={o.id}>
                        <td>
                          {o.label}
                          <span className="muted small block">{o.citation}</span>
                        </td>
                        <td>{o.due_date_pt ? `${o.due_date_pt} · Day ${o.due_bd}` : '—'}</td>
                        <td>{STATUS_LABEL[o.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section>
              <h3>Trusted Contact disposition</h3>
              <p>
                {packet.trusted_contact_disposition.on_file ?? 'None on file'} · {TC_STATUS_LABEL[packet.trusted_contact_disposition.status]}
                {packet.trusted_contact_disposition.rationale && <> · “{packet.trusted_contact_disposition.rationale}”</>}
              </p>
            </section>

            <section>
              <h3>Identity signal snapshot</h3>
              <pre className="mono code">{JSON.stringify(packet.signal_snapshot, null, 2)}</pre>
            </section>

            <section>
              <h3>Recorded approvals</h3>
              {packet.approvals.length === 0 ? (
                <p className="muted">No approvals recorded.</p>
              ) : (
                <div className="ptable-scroll">
                <table className="ptable">
                  <thead>
                    <tr>
                      <th scope="col" className="num">Seq</th>
                      <th scope="col">Action</th>
                      <th scope="col">Role</th>
                      <th scope="col">Outcome</th>
                      <th scope="col">When (PT)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {packet.approvals.map((a) => (
                      <tr key={a.seq}>
                        <td className="num">{a.seq}</td>
                        <td>{ACTION_TEXT[a.action] ?? a.action}</td>
                        <td>{roleLabel(a.role)}</td>
                        <td>{a.outcome === 'APPLIED' ? 'Done' : 'Blocked'}</td>
                        <td>
                          {a.at_pt} · Day {a.sim_bd}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </section>

            <section>
              <h3>Ledger digest</h3>
              <p className="verdict" data-ok={packet.ledger_summary.verdict.ok}>
                {packet.ledger_summary.verdict.ok
                  ? `Chain verified · ${packet.ledger_summary.length} entries`
                  : `Chain broken at seq ${packet.ledger_summary.verdict.broken_seq}`}
              </p>
              <p className="muted small">Root SHA-256</p>
              <p className="mono digest" data-testid="packet-digest">
                {packet.ledger_summary.root_sha256 ?? '—'}
              </p>
            </section>
          </article>
        )}
      </div>
    </div>
  )
}
