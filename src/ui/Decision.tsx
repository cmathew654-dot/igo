import { useState } from 'react'
import { DRAFT_BANNER, DRAFT_KINDS, renderDraft, type DraftKind } from '../drafts/templates'
import { downloadText } from '../export/download'
import { Section } from './controls'
import type { View } from './view'

const DRAFT_TAB: Record<DraftKind, string> = {
  CLIENT_HOLD_NOTICE: 'Client notice',
  TC_CALL_SCRIPT: 'Trusted contact call script',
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
