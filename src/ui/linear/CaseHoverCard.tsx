import { useEffect, useState } from 'react'
import type { CaseId } from '../../types'
import type { QueueBucket } from '../../state/selectors'
import { CASES } from '../../fixtures/cases'
import { usdCompact } from '../../desk/model'
import { BUCKET_LABEL } from './overview'

export interface HoverTarget {
  id: CaseId
  x: number
  y: number
  context?: string
}

export interface HoverCaseInfo {
  stackNote: string
  done: number
  total: number
  bucket: QueueBucket
  role: string
  offline: boolean
  tampered: boolean
}

/** Shared live hover preview card: consumes precomputed Dashboard metrics so counts/roles never drift. */
export function CaseHoverCard({
  target,
  info,
}: {
  target: HoverTarget | null
  info: Record<CaseId, HoverCaseInfo>
}) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useEffect(() => {
    if (!target) {
      setPos(null)
      return
    }
    const w = 290
    const h = 160
    const pad = 12
    const vw = window.innerWidth
    const vh = window.innerHeight
    const left = Math.min(Math.max(pad, target.x + 14), vw - w - pad)
    const top = target.y + h + 20 > vh ? Math.max(pad, target.y - h - 10) : Math.max(pad, target.y + 14)
    setPos({ left, top })
  }, [target])

  if (!target || !pos) return null
  const f = CASES[target.id]
  const row = info[target.id]
  const wash = row.bucket === 'CLEAR' ? 'success' : row.bucket === 'REVIEW' ? 'warning' : 'error'
  const warn = row.tampered
    ? 'Audit log tampered — approval locked'
    : row.offline
      ? 'Identity check offline — manual review'
      : null

  return (
    <div
      className="lin-hover-card"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      role="tooltip"
      data-testid="case-hover-card"
    >
      <div className="lin-hc-top">
        <strong>
          <span className="lin-num lin-case-id">{target.id}</span> · {f.client.display_name}
        </strong>
        <span className="lin-chip" data-wash={wash}>
          {BUCKET_LABEL[row.bucket]}
        </span>
      </div>
      <p className="lin-hc-title">
        {f.title} · <strong className="lin-num">{usdCompact(f.event.amount_usd)}</strong>
      </p>
      <p className="lin-hc-meta">
        <span>{row.stackNote}</span>
        <span className="lin-num">{row.done}/{row.total} checks · {row.role}</span>
      </p>
      {warn && <p className="lin-hc-ctx" style={{ color: 'var(--error-text)' }}>{warn}</p>}
      {target.context && <p className="lin-hc-ctx">{target.context}</p>}
      <span className="lin-hc-cue">Click to open case →</span>
    </div>
  )
}
