import type { CSSProperties } from 'react'
import { Section } from './controls'
import { roleLabel } from './labels'
import type { Ledger } from './useLedger'

const ACTION_LABEL: Record<string, string> = {
  CASE_OPENED: 'Case opened',
  SIGNAL_RECEIVED: 'Identity check completed',
  SET_ADAPTER_MODE: 'Identity check mode changed',
  SET_REGIME: 'Firm regime changed',
  TOGGLE_STRUCTURING: 'Structuring test toggled',
  ACK_RULE: 'Rule acknowledged',
  CLEAR_GATE: 'Requirement completed',
  PLACE_HOLD: 'Hold placed',
  NOTIFY_AUTHORIZED_PARTIES: 'Authorized parties notified',
  NOTIFY_TRUSTED_CONTACT: 'Trusted contact notified',
  SUPPRESS_TC_NOTICE: 'Trusted contact notice withheld',
  EXTEND_INTERNAL_REVIEW: 'Internal extension (+10 bd)',
  LOG_AGENCY_REPORT: 'Agency report logged',
  EXTEND_AGENCY_REPORTED: 'Agency extension (+30 bd)',
  LOG_CA_AGENCY_EXTENSION_REQUEST: 'CA agency extension logged',
  FILE_WRITTEN_REPORT: 'Written report filed',
  CCO_ESCALATE: 'Escalated to CCO',
  REJECT_REQUEST: 'Request rejected / exception taken',
  APPROVE_RELEASE: 'Approved',
  SET_ROLE: 'Reviewer role changed',
}

const SOURCE_LABEL: Record<string, string> = {
  SUGGESTED: 'Suggested text',
  EDITED: 'Edited suggestion',
  TYPED: 'Typed',
}

function cleanWhy(text: string) {
  return text
    .replace('Identity signal returned status TIMEOUT, risk band UNKNOWN.', 'Timed out — manual review required.')
    .replace('Identity signal returned status UNAVAILABLE, risk band UNKNOWN.', 'Unavailable — manual review required.')
    .replace(/^Identity signal returned status \w+, risk band (\w+)\.$/, (_, b: string) => `Risk level: ${b.toLowerCase()}.`)
}

export function LedgerRail({ ledger, tampered, onVerify, onRestore }: { ledger: Ledger; tampered: boolean; onVerify: () => void; onRestore: () => void }) {
  const { entries, verdict, sweepRun, stepMs } = ledger
  const broken = verdict && !verdict.ok ? verdict.broken_seq : null
  return (
    <Section id="ledger" title="Activity log" meta={<span>Tamper-evident record · {entries.length} entries</span>}>
      <div className="ledger-actions">
        <button type="button" className="btn" data-testid="btn-verify" onClick={onVerify}>
          Verify integrity <kbd>V</kbd>
        </button>
        {tampered && (
          <button type="button" className="btn btn-quiet" data-testid="btn-restore" onClick={onRestore}>
            Restore log
          </button>
        )}
        <details className="lin-raw lin-audit-test" data-testid="audit-test-fold">
          <summary>Test integrity alert</summary>
          <div className="lin-audit-test-row">
            <span className="lin-h-meta">Mutates one in-browser entry to confirm FINRA 4511 / SEA 17a-4(f) lock behavior.</span>
            <button type="button" className="btn btn-quiet" data-testid="btn-tamper" onClick={() => ledger.tamper()}>
              Simulate tamper
            </button>
          </div>
        </details>
      </div>
      <div className="verdict-slot" aria-live="polite">
        {verdict && (
          <p className="verdict" data-ok={verdict.ok} data-testid="chain-verdict">
            <span className="verdict-word">{verdict.ok ? 'INTACT' : 'TAMPERED'}</span>
            <span>
              {verdict.ok
                ? `Verified · ${verdict.length} entries · fingerprint ${verdict.head_hash.slice(0, 8)}`
                : `Tamper detected at entry ${verdict.broken_seq} — approval is locked until you restore the log.`}
            </span>
          </p>
        )}
      </div>
      <ol className="ledger" key={sweepRun ?? 'idle'} data-sweep={sweepRun !== null}>
        {entries.map((e) => (
          <li
            key={e.seq}
            className="lrow"
            data-action={e.action}
            data-outcome={e.outcome}
            data-broken={e.seq === broken}
            data-testid={`ledger-row-${e.seq}`}
            style={{ '--d': `${e.seq * stepMs}ms` } as CSSProperties}
          >
            <span className="l-seq">{e.seq}</span>
            <span className="l-action">{ACTION_LABEL[e.action] ?? e.action}</span>
            <span className="l-out">{e.outcome === 'APPLIED' ? 'Done' : 'Blocked'}</span>
            <span className="l-meta">
              {e.actor_name} · {roleLabel(e.actor_role)} · {e.timestamp_pt}
            </span>
            <span className="l-why">
              {typeof e.detail.rationale_source === 'string' && (
                <span className="l-tag" data-source={e.detail.rationale_source} data-testid={`ledger-tag-${e.seq}`}>
                  {SOURCE_LABEL[e.detail.rationale_source] ?? e.detail.rationale_source}
                </span>
              )}
              {cleanWhy(e.rationale)}
            </span>
            <span className="l-hash mono" title={`entry ${e.entry_hash}\nprev ${e.prev_hash}`}>
              <span className="l-prev">{e.prev_hash.slice(0, 8)}</span>
              <span className="l-link" aria-label="links to" />
              <span className="l-entry">{e.entry_hash.slice(0, 8)}</span>
            </span>
          </li>
        ))}
        {entries.length > 0 && (
          <li className="lrow-pending" data-testid="ledger-pending">
            Next entry links to <span className="mono">{entries[entries.length - 1].entry_hash.slice(0, 8)}</span>
          </li>
        )}
      </ol>
    </Section>
  )
}
