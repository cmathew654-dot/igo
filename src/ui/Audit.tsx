import type { CSSProperties } from 'react'
import { formatIsoPT } from '../format'
import { SIGNAL_UNAVAILABLE_MESSAGE } from '../state/selectors'
import { Section, Segmented, SimBadge } from './controls'
import { ADAPTER_MODES, roleLabel, timeOnly } from './labels'
import type { Ledger } from './useLedger'
import type { Dispatch, View } from './view'

export function SignalPanel({ v, dispatch, waiting }: { v: View; dispatch: Dispatch; waiting: boolean }) {
  const { s, f } = v
  const sig = s.signal
  const failed = sig !== null && (sig.status === 'TIMEOUT' || sig.status === 'UNAVAILABLE')
  const { requested_at_utc, ...req } = f.signal_request
  // Display copy only: the contract field stays requested_at_utc; the screen shows it in Pacific Time.
  const reqDisplay = { ...req, requested_at_pt: formatIsoPT(requested_at_utc) }
  return (
    <Section
      id="signal"
      title="Identity signal adapter"
      meta={
        <span className="badges">
          <SimBadge>Simulated</SimBadge>
          <SimBadge>Mock</SimBadge>
        </span>
      }
    >
      <p className="plug">
        The servicing event calls the identity provider before money moves. The response can block release or demand principal review; it never clears a hold by
        itself.
      </p>
      <Segmented
        name="adapter"
        legend="Adapter response"
        value={s.adapter_mode}
        options={ADAPTER_MODES}
        onChange={(mode) => dispatch({ type: 'SET_ADAPTER_MODE', mode })}
        testid={(m) => `adapter-${m}`}
      />
      <dl className="sig-facts" data-testid="signal-facts">
        <div>
          <dt>Provider</dt>
          <dd>{sig?.provider ?? 'SentiLink (mock adapter)'}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd data-testid="signal-status">{sig ? sig.status : 'REQUESTING'}</dd>
        </div>
        <div>
          <dt>latency_ms</dt>
          <dd>{sig ? sig.latency_ms : '—'}</dd>
        </div>
        <div>
          <dt>Risk band</dt>
          <dd>{sig?.risk_band ?? '—'}</dd>
        </div>
      </dl>
      {waiting && (
        <div className="requesting" role="status" data-testid="signal-requesting">
          <span className="hairline-progress" />
          <span className="muted">Requesting identity signal…</span>
        </div>
      )}
      {failed && (
        <p className="fail-closed" role="alert" data-testid="signal-unavailable">
          {SIGNAL_UNAVAILABLE_MESSAGE}
          <span>Fails closed: release stays locked until a person reviews the identity manually.</span>
        </p>
      )}
      <div className="json-pair">
        <figure className="json">
          <figcaption>
            IdentitySignalRequest <span className="muted">· requested_at shown in PT</span>
          </figcaption>
          <pre className="mono" data-testid="signal-request-json">{JSON.stringify(reqDisplay, null, 2)}</pre>
        </figure>
        <figure className="json">
          <figcaption>IdentitySignalResponse</figcaption>
          <pre className="mono" data-testid="signal-response-json">{sig ? JSON.stringify(sig, null, 2) : '// awaiting response'}</pre>
        </figure>
      </div>
    </Section>
  )
}

export function LedgerRail({ ledger, onVerify }: { ledger: Ledger; onVerify: () => void }) {
  const { entries, verdict, sweepRun, stepMs } = ledger
  const broken = verdict && !verdict.ok ? verdict.broken_seq : null
  return (
    <Section id="ledger" title="Audit ledger" meta={<span>SHA-256 hash chain · {entries.length} entries</span>}>
      <div className="ledger-actions">
        <button type="button" className="btn" data-testid="btn-verify" onClick={onVerify}>
          Verify chain <kbd>V</kbd>
        </button>
        <button type="button" className="btn btn-quiet" data-testid="btn-tamper" onClick={() => ledger.tamper()}>
          Tamper test
        </button>
      </div>
      <div className="verdict-slot" aria-live="polite">
        {verdict && (
          <p className="verdict" data-ok={verdict.ok} data-testid="chain-verdict">
            {verdict.ok
              ? `Chain verified · ${verdict.length} entries · head ${verdict.head_hash.slice(0, 4)}…`
              : `Chain broken at seq ${verdict.broken_seq} — release locked. Reset (R) restores the case.`}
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
              {timeOnly(formatIsoPT(e.at_utc))} · {roleLabel(e.actor_role)} · Day {e.sim_bd}
            </span>
            <span className="l-meta l-why">{e.rationale}</span>
            <span className="l-hash mono" title={`entry ${e.entry_hash}\nprev ${e.prev_hash}`}>
              {e.entry_hash.slice(0, 8)} <span className="muted">← {e.prev_hash.slice(0, 4)}</span>
            </span>
          </li>
        ))}
      </ol>
    </Section>
  )
}

export function AiBoundary() {
  return (
    <Section id="ai" title="AI boundary">
      <p className="muted small">No AI runs in this prototype. If a Phase-2 model is added, these lines hold:</p>
      <div className="two-col ai">
        <div>
          <h3 className="sub">May</h3>
          <ul className="plain">
            <li>Extract candidate spans from notes and documents, with exact quotes</li>
            <li>Draft prose for a person to edit</li>
          </ul>
        </div>
        <div>
          <h3 className="sub">May never</h3>
          <ul className="plain">
            <li>Compute dates or clocks</li>
            <li>Trigger or clear a hold</li>
            <li>Alter audit hashes</li>
            <li>Release funds</li>
          </ul>
        </div>
      </div>
    </Section>
  )
}

const KEYS: Array<[string, string]> = [
  ['1–4', 'Switch case'],
  ['S', 'Cycle signal'],
  ['V', 'Verify chain'],
  ['E', 'Exam packet'],
  ['R', 'Reset case'],
  ['Esc', 'Close packet'],
]

export const Shortcuts = () => (
  <section className="keys" aria-label="Keyboard shortcuts">
    {KEYS.map(([k, label]) => (
      <span key={k}>
        <kbd>{k}</kbd> {label}
      </span>
    ))}
  </section>
)
