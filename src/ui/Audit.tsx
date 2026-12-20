import type { CSSProperties } from 'react'
import { Section } from './controls'
import { roleLabel } from './labels'
import type { Ledger } from './useLedger'

export function LedgerRail({ ledger, tampered, onVerify, onRestore }: { ledger: Ledger; tampered: boolean; onVerify: () => void; onRestore: () => void }) {
  const { entries, verdict, sweepRun, stepMs } = ledger
  const broken = verdict && !verdict.ok ? verdict.broken_seq : null
  return (
    <Section id="ledger" title="Activity log" meta={<span>Tamper-evident record · {entries.length} entries</span>}>
      <div className="ledger-actions">
        <button type="button" className="btn" data-testid="btn-verify" onClick={onVerify}>
          Verify integrity <kbd>V</kbd>
        </button>
        <button type="button" className="btn btn-quiet" data-testid="btn-tamper" onClick={() => ledger.tamper()}>
          Simulate tamper
        </button>
        <button type="button" className="btn btn-quiet" data-testid="btn-restore" disabled={!tampered} onClick={onRestore}>
          Restore
        </button>
      </div>
      <div className="verdict-slot" aria-live="polite">
        {verdict && (
          <p className="verdict" data-ok={verdict.ok} data-testid="chain-verdict">
            <span className="verdict-word">{verdict.ok ? 'INTACT' : 'TAMPERED'}</span>
            <span>
              {verdict.ok
                ? `Verified · ${verdict.length} entries · fingerprint ${verdict.head_hash.slice(0, 8)}`
                : `Tamper detected at entry ${verdict.broken_seq} — release is locked until you restore the log.`}
            </span>
          </p>
        )}
      </div>
      <ol className="ledger" key={sweepRun ?? 'idle'} data-sweep={sweepRun !== null}>
        {entries.map((e) => (
          <li
            key={e.seq}
            className="lrow"
            data-outcome={e.outcome}
            data-broken={e.seq === broken}
            data-testid={`ledger-row-${e.seq}`}
            style={{ '--d': `${e.seq * stepMs}ms` } as CSSProperties}
          >
            <span className="l-seq">{e.seq}</span>
            <span className="l-action">{e.action}</span>
            <span className="l-out">{e.outcome}</span>
            <span className="l-meta">
              {e.actor_name} · {roleLabel(e.actor_role)} · {e.timestamp_pt}
            </span>
            <span className="l-why">
              {typeof e.detail.rationale_source === 'string' && (
                <span className="l-tag" data-source={e.detail.rationale_source} data-testid={`ledger-tag-${e.seq}`}>
                  {e.detail.rationale_source}
                </span>
              )}
              {e.rationale}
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
