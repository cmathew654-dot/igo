import { useEffect, useState } from 'react'
import { DRAFT_BANNER, DRAFT_KINDS, renderDraft, type DraftKind } from '../drafts/templates'
import { downloadText } from '../export/download'
import { CopyMorphIcon } from './AnimatedIcons'
import { Section } from './controls'
import type { View } from './view'

const DRAFT_TAB: Record<DraftKind, string> = {
  CLIENT_HOLD_NOTICE: 'Client notice',
  TC_CALL_SCRIPT: 'Trusted contact call script',
  COMPLIANCE_MEMO: 'Compliance memo',
  WRITTEN_REPORT_WORKSHEET: 'Written report (CA)',
}

export function Drafts({ v }: { v: View }) {
  const drafts = DRAFT_KINDS.map((k) => ({ kind: k, draft: renderDraft(k, v.draftCtx) }))
  const applicable = drafts.filter((d) => d.draft.applicable)
  const skipped = drafts.filter((d) => !d.draft.applicable)
  const [kind, setKind] = useState<DraftKind>(applicable[0]?.kind ?? DRAFT_KINDS[0])
  const [copied, setCopied] = useState(false)

  // When switching cases, never stay stranded on a draft that does not apply to the new case.
  useEffect(() => {
    if (!applicable.some((d) => d.kind === kind) && applicable[0]) {
      setKind(applicable[0].kind)
      setCopied(false)
    }
  }, [v.f.id, kind, applicable])

  const active = drafts.find((d) => d.kind === kind)?.draft ?? applicable[0]?.draft ?? drafts[0].draft
  const body = active.body.startsWith(active.banner) ? active.body.slice(active.banner.length).trimStart() : active.body

  return (
    <Section id="drafts" title="Drafts" meta={<span>Copy or download only · nothing is sent</span>}>
      <div className="tabs draft-tabs" role="tablist" aria-label="Draft documents">
        {applicable.map(({ kind: k }) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`draft-tab-${k}`}
            aria-selected={k === active.kind}
            aria-controls="draft-panel"
            className="tab"
            data-applicable="true"
            data-testid={`draft-tab-${k}`}
            onClick={() => {
              setKind(k)
              setCopied(false)
            }}
          >
            {DRAFT_TAB[k]}
          </button>
        ))}
      </div>
      <div className="draft" id="draft-panel" role="tabpanel" aria-labelledby={`draft-tab-${active.kind}`} data-testid="draft-panel">
        <h3 className="draft-title">{active.title}</h3>
        <p className="draft-banner" data-testid="draft-banner">
          {DRAFT_BANNER}
        </p>
        <pre className="draft-body">{body}</pre>
        <div className="draft-actions">
          <button
            type="button"
            className="btn"
            data-testid="draft-copy"
            onClick={() => navigator.clipboard?.writeText(active.body).then(() => setCopied(true), () => setCopied(false))}
          >
            <CopyMorphIcon copied={copied} size={14} />
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button type="button" className="btn" data-testid="draft-download" onClick={() => downloadText(`${v.f.id}-${active.kind.toLowerCase()}.txt`, 'text/plain', active.body)}>
            Download .txt
          </button>
        </div>
      </div>
      {skipped.length > 0 && (
        <p className="lin-note">
          Not applicable to this case: {skipped.map((s) => DRAFT_TAB[s.kind]).join(', ')}.
        </p>
      )}
    </Section>
  )
}
