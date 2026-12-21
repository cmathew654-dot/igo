import { useMemo, useState } from 'react'
import { AlertTriangle, Calendar, CheckCircle2, ChevronRight, Clock, Layers, ShieldAlert } from 'lucide-react'
import type { CaseId, CaseState } from '../../types'
import { CASES, CASE_ORDER } from '../../fixtures/cases'
import { formatDateInt, usd } from '../../format'
import { HOLIDAYS, addBusinessDays, effectiveDay0, isBusinessDay, toDateInt, toIso } from '../../rules/calendar'
import { structuringAggregate, trailingMultiple } from '../../rules/engine'
import { buildMatrix, usdCompact } from '../../desk/model'
import { isExpiredLocked, queueBucket, RANK } from '../../state/selectors'
import { derive } from '../view'
import { BUCKET_LABEL, checkProgress, roleNeeded } from './overview'
import { CaseHoverCard, type HoverCaseInfo, type HoverTarget } from './CaseHoverCard'
import type { LinearTab } from './LinearView'

type AlertFilter = 'all' | 'holds' | 'deadlines' | 'routine'
type StackId = 'all' | 'fidelity' | 'schwab' | 'raymond'

const STACK_META: Record<Exclude<StackId, 'all'>, { label: string; short: string; crm: string }> = {
  fidelity: { label: 'Fidelity · Wealthscape', short: 'Fidelity', crm: 'Salesforce / Wealthbox' },
  schwab: { label: 'Schwab · Advisor Center', short: 'Schwab', crm: 'Wealthbox CRM' },
  raymond: { label: 'Raymond James · Client Ctr', short: 'Raymond James', crm: 'Redtail CRM' },
}

const CASE_STACK: Record<CaseId, Exclude<StackId, 'all'>> = {
  C01: 'fidelity',
  C02: 'schwab',
  C03: 'raymond',
  C04: 'fidelity',
}

const CASE_STACK_NOTE: Record<CaseId, string> = {
  C01: 'Fidelity · Salesforce',
  C02: 'Schwab · Wealthbox',
  C03: 'Raymond James · Redtail',
  C04: 'Fidelity · Wealthbox',
}

interface DashAlert {
  id: string
  caseId: CaseId
  tab?: LinearTab
  kind: Exclude<AlertFilter, 'all'>
  severity: 'error' | 'warning' | 'info' | 'success'
  title: string
  detail: string
  rule: string
  role: string
  when: string
}

interface CalEvent {
  date: number
  caseId: CaseId
  tone: 'error' | 'warning' | 'info' | 'success'
  label: string
  tip: string
}

const CAL_START = toDateInt('2026-12-14') // Mon Dec 14, 2026
const CAL_WEEKS = 7 // covers Dec 14, 2026 -> Fri Jan 29, 2027 (includes Dec 25, Jan 1, Jan 18, T+2, T+15, CA 25 bd cap)
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

function buildWeeks(): number[][] {
  const weeks: number[][] = []
  for (let w = 0; w < CAL_WEEKS; w++) {
    const row: number[] = []
    for (let d = 0; d < 5; d++) row.push(CAL_START + w * 7 + d)
    weeks.push(row)
  }
  return weeks
}
const WEEKS = buildWeeks()
const HOLIDAY_MAP = new Map(HOLIDAYS.filter((h) => h.nyse).map((h) => [h.date, h.name]))
const shortMd = (d: number) => {
  const iso = toIso(d)
  const mon = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(iso.slice(5, 7))]
  return `${mon} ${Number(iso.slice(8, 10))}`
}

const PRIORITY_ORDER: Record<string, number> = { EXPIRED: 0, HOLD: 1, REVIEW: 2, REJECTED: 3, CLEAR: 4 }

export function DashboardPanel({
  states,
  chainBrokenByCase,
  onOpenCase,
}: {
  states: Record<CaseId, CaseState>
  chainBrokenByCase: Partial<Record<CaseId, boolean>>
  onOpenCase: (id: CaseId, tab?: LinearTab) => void
}) {
  const [filter, setFilter] = useState<AlertFilter>('all')
  const [stackFilter, setStackFilter] = useState<StackId>('all')
  const [hover, setHover] = useState<HoverTarget | null>(null)
  const activeRegime = states.C01.regime
  const showHover = (id: CaseId, e: React.PointerEvent | React.FocusEvent, context?: string) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const x = 'clientX' in e && e.clientX > 0 ? e.clientX : r.left + r.width / 2
    const y = 'clientY' in e && e.clientY > 0 ? e.clientY : r.bottom
    setHover({ id, x, y, context })
  }
  const clearHover = () => setHover(null)

  const data = useMemo(() => {
    const rows = CASE_ORDER.map((id) => {
      const f = CASES[id]
      const s = states[id]
      const v = derive(s)
      const chainOk = !chainBrokenByCase[id] && !s.tampered
      const cols = buildMatrix(v, chainOk)
      const holdActive = ['INITIAL', 'INTERNAL_EXTENSION', 'AGENCY_EXTENSION'].includes(s.hold.stage) && s.hold.placed_bd !== null
      const prog = checkProgress(cols, v)
      const bucket = queueBucket(f, s)
      const agg = structuringAggregate(f, s)
      const mult = trailingMultiple(f)
      const needsPrincipal = f.gates.some((g) => !s.gates_cleared[g.id] && RANK[g.min_role] >= RANK.REGISTERED_PRINCIPAL_24)
      const role = roleNeeded(bucket, needsPrincipal)
      const offline = !!(s.signal && (s.signal.status === 'TIMEOUT' || s.signal.status === 'UNAVAILABLE'))
      const day0 = effectiveDay0(f.event.requested_at_utc).day0
      return { id, f, s, v, bucket, holdActive, items: prog.items, done: prog.done, total: prog.total, role, offline, agg, mult, needsPrincipal, day0, chainOk }
    })

    // KPI computations — strictly from live desk state, zero invented metrics
    const openRows = rows.filter((r) => r.bucket !== 'CLEAR' && r.bucket !== 'REJECTED')
    const pendingUsd = openRows.reduce((sum, r) => sum + r.f.event.amount_usd, 0)
    const rollupUsd = openRows.reduce((sum, r) => sum + (r.agg?.aggregate_usd ?? 0), 0)
    const holdsCount = openRows.filter((r) => r.bucket === 'HOLD' || r.bucket === 'EXPIRED').length
    const reviewCount = openRows.filter((r) => r.bucket === 'REVIEW').length
    const approvedCount = rows.filter((r) => r.bucket === 'CLEAR').length
    const expiredCount = rows.filter((r) => r.bucket === 'EXPIRED').length

    // Live NYSE calendar events across all 4 cases
    const events: CalEvent[] = []
    const alerts: DashAlert[] = []
    let nextBinding: { date: number; label: string; caseId: CaseId } | null = null
    const trackBinding = (date: number, label: string, caseId: CaseId) => {
      if (!nextBinding || date < nextBinding.date) nextBinding = { date, label, caseId }
    }

    for (const r of rows) {
      const { id, f, s, v, bucket, holdActive, agg, day0, chainOk, offline } = r
      const expired = isExpiredLocked(s)
      const finra = v.rails.finra
      const ca = v.rails.ca
      const booksRule = finra ? 'FINRA 4511 · 17a-4(f)' : 'Firm WSP · books & records'
      const expRule = finra && ca ? 'FINRA 2165 · CA 15630.2' : finra ? 'FINRA 2165' : 'CA WIC § 15630.2'
      if (!chainOk) {
        alerts.push({
          id: `${id}-tamper`,
          caseId: id,
          tab: 'activity',
          kind: 'holds',
          severity: 'error',
          title: `${id} · Audit log tampered — approval locked`,
          detail: `${f.client.display_name}: restore log integrity before approving any funds.`,
          rule: booksRule,
          role: 'CCO',
          when: 'Immediate',
        })
      }
      if (offline) {
        alerts.push({
          id: `${id}-offline`,
          caseId: id,
          tab: 'signals',
          kind: 'holds',
          severity: 'error',
          title: `${id} · Identity check offline — manual review`,
          detail: `${f.client.display_name}: automated check timed out; verify independently by phone.`,
          rule: 'SEC Reg S-ID',
          role: 'Ops / S24',
          when: 'Immediate',
        })
      }
      if (expired) {
        alerts.push({
          id: `${id}-exp`,
          caseId: id,
          kind: 'deadlines',
          severity: 'error',
          title: `${id} · Statutory hold expired — CCO escalation required`,
          detail: `${f.client.display_name}: approval is locked until CCO reviews and escalates.`,
          rule: expRule,
          role: 'CCO',
          when: `Day ${s.scrub_bd}`,
        })
      }

      if (v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD' && bucket !== 'CLEAR' && bucket !== 'REJECTED') {
        const anchor = holdActive ? addBusinessDays(day0, s.hold.placed_bd!) : day0
        const noticeDone = s.parties_notified_bd !== null && (!finra || !f.trusted_contact || s.tc.status !== 'PENDING')
        const noticeDt = addBusinessDays(anchor, 2)
        const expiryDt = holdActive && s.hold.expires_bd !== null ? addBusinessDays(day0, s.hold.expires_bd) : addBusinessDays(anchor, 15)
        const extended = holdActive && s.hold.expires_bd !== null && s.hold.expires_bd > (s.hold.placed_bd ?? 0) + 15
        const maxDt = addBusinessDays(anchor, ca ? 25 : 55)
        const hypSuffix = holdActive ? '' : ' (if held)'
        events.push({
          date: anchor,
          caseId: id,
          tone: 'error',
          label: holdActive ? 'C01 Hold start' : 'C01 Wire req',
          tip: holdActive ? 'C01 Statutory hold placed' : 'C01 $185K wire request (past 1:00 PM PT cutoff -> Day 0)',
        })
        if (!holdActive || (!noticeDone && !expired)) {
          events.push({
            date: noticeDt,
            caseId: id,
            tone: 'warning',
            label: 'C01 T+2 notice',
            tip: `C01 Party & Trusted Contact notice due (2 bd)${hypSuffix}`,
          })
        }
        events.push({
          date: expiryDt,
          caseId: id,
          tone: 'error',
          label: extended ? 'C01 Hold ends' : 'C01 T+15 ends',
          tip: extended ? `C01 Extended hold ends (${formatDateInt(expiryDt)})` : `C01 Initial 15-bd hold expires${hypSuffix}`,
        })
        if (maxDt <= CAL_START + CAL_WEEKS * 7 && !extended) {
          events.push({
            date: maxDt,
            caseId: id,
            tone: 'info',
            label: `C01 ${ca ? 'CA cap' : 'Max'}`,
            tip: `C01 ${ca ? 'CA 25 bd cap (earliest clock binds)' : 'FINRA max extension'}${hypSuffix}`,
          })
        }
        if (holdActive && !expired) {
          if (!noticeDone) trackBinding(noticeDt, 'C01 T+2 notice', id)
          else trackBinding(expiryDt, extended ? 'C01 Hold ends' : 'C01 T+15 ends', id)
        }

        if (!expired) {
          alerts.push({
            id: `${id}-2165`,
            caseId: id,
            kind: 'deadlines',
            severity: holdActive ? 'error' : 'warning',
            title: `${id} · ${holdActive ? 'Active elder-exploitation hold' : 'Recommended elder-exploitation hold'} (${usd(f.event.amount_usd)})`,
            detail: finra && ca
              ? 'Dual regime: CA WIC § 15630.2 caps the hold at 25 bd (no self-extension) — overrides FINRA 55 bd max.'
              : ca
                ? 'CA RIA regime: 15 bd delay, extends to 25 bd only if APS, LE, or DFPI requests it.'
                : 'FINRA BD regime: 15 bd initial, +10 bd internal review, +30 bd after agency report (55 bd max).',
            rule: expRule,
            role: 'Principal · S24',
            when: holdActive ? (noticeDone ? `Ends ${shortMd(expiryDt)}` : `Notice ${shortMd(noticeDt)}`) : 'Pre-hold',
          })
        }
        if (agg) {
          alerts.push({
            id: `${id}-struct`,
            caseId: id,
            tab: 'signals',
            kind: 'holds',
            severity: 'warning',
            title: `${id} · Cross-account structuring rollup (+${usdCompact(agg.aggregate_usd)})`,
            detail: `${agg.count} prior transfers across ${agg.account_count} accounts stayed under the ${usd(agg.threshold_usd)} per-ticket rule — household total is ${usd(agg.aggregate_usd + f.event.amount_usd)}.`,
            rule: 'Household View',
            role: 'Principal · S24',
            when: '5-bd window',
          })
        }
      } else if (v.cls === 'NON_2165_ESTATE_HOLD' && bucket !== 'CLEAR' && bucket !== 'REJECTED') {
        events.push({ date: day0, caseId: id, tone: 'warning', label: 'C02 Estate', tip: 'C02 Deceased-owner IRA frozen awaiting probate docs' })
        alerts.push({
          id: `${id}-estate`,
          caseId: id,
          kind: 'holds',
          severity: 'warning',
          title: `${id} · Contested beneficiary vs. 2024 will (${usd(f.event.amount_usd)})`,
          detail: '2021 custodian designation names sibling Carlos Morales; estate cites a later will. Counsel memo required before payout.',
          rule: finra ? 'FINRA 2090 · Firm WSP' : 'Firm WSP',
          role: 'Principal · S24',
          when: 'Frozen · day 9',
        })
      } else if (v.cls === 'ATO_FRAUD_OPS_HOLD' && bucket !== 'CLEAR' && bucket !== 'REJECTED') {
        events.push({ date: addBusinessDays(day0, 1), caseId: id, tone: 'error', label: 'C03 ACAT T+1', tip: 'C03 ACAT validation window (1 bd)' })
        events.push({ date: addBusinessDays(day0, 3), caseId: id, tone: 'warning', label: 'C03 ACAT T+3', tip: 'C03 ACAT delivery deadline (3 bd)' })
        trackBinding(addBusinessDays(day0, 1), 'C03 ACAT validation', id)
        alerts.push({
          id: `${id}-acat`,
          caseId: id,
          kind: 'deadlines',
          severity: 'error',
          title: `${id} · Suspected account takeover on full ACAT-out (${usd(f.event.amount_usd)})`,
          detail: 'Email, phone (2-day VoIP), and address changed 48h ago; LOA signature mismatch. Escalate inside ACAT reclaim window.',
          rule: finra ? 'FINRA 11870 · Reg S-ID' : 'SEC Reg S-ID · Firm WSP',
          role: 'Ops / S24',
          when: `Valid. ${shortMd(addBusinessDays(day0, 1))}`,
        })
      } else if (v.cls === 'ADULT_65_PLUS_INFO_ONLY' && bucket !== 'CLEAR' && bucket !== 'REJECTED') {
        events.push({ date: day0, caseId: id, tone: 'info', label: 'C04 Escrow', tip: 'C04 First American Title escrow wire ($310K)' })
        alerts.push({
          id: `${id}-escrow`,
          caseId: id,
          kind: 'routine',
          severity: 'info',
          title: `${id} · Routine real-estate closing (${usd(f.event.amount_usd)})`,
          detail: 'No contact changes in 180 days; CRM documented closing 6 weeks ago. Confirm via public directory callback.',
          rule: 'SEC Reg S-ID · WSP',
          role: offline ? 'Ops / S24' : 'Ops Analyst',
          when: shortMd(day0),
        })
      } else if (bucket === 'CLEAR') {
        alerts.push({
          id: `${id}-clear`,
          caseId: id,
          kind: 'routine',
          severity: 'success',
          title: `${id} · Approved (${usd(f.event.amount_usd)})`,
          detail: `${f.client.display_name}: all checks verified and archived to tamper-evident record.`,
          rule: finra ? 'FINRA 4511 · 17a-4' : 'Firm WSP · books & records',
          role: 'Complete',
          when: 'Done',
        })
      }
    }

    const sortedRows = [...rows].sort((a, b) => (PRIORITY_ORDER[a.bucket] ?? 9) - (PRIORITY_ORDER[b.bucket] ?? 9) || b.f.event.amount_usd - a.f.event.amount_usd)
    const todayDate = effectiveDay0(CASES.C01.event.requested_at_utc).day0 + 0 // Thu Dec 17, 2026 anchor for queue
    return {
      rows: sortedRows,
      pendingUsd,
      rollupUsd,
      openCount: openRows.length,
      holdsCount,
      reviewCount,
      approvedCount,
      expiredCount,
      events,
      alerts,
      nextBinding: nextBinding as { date: number; label: string; caseId: CaseId } | null,
      todayDate,
    }
  }, [states, chainBrokenByCase])

  const visibleAlerts = data.alerts.filter((a) => (filter === 'all' || a.kind === filter) && (stackFilter === 'all' || CASE_STACK[a.caseId] === stackFilter))
  const visibleRows = data.rows.filter((r) => stackFilter === 'all' || CASE_STACK[r.id] === stackFilter)
  const visibleEvents = data.events.filter((e) => stackFilter === 'all' || CASE_STACK[e.caseId] === stackFilter)
  const stackCounts = (['fidelity', 'schwab', 'raymond'] as const).map((sid) => {
    const matched = data.rows.filter((r) => CASE_STACK[r.id] === sid)
    return {
      id: sid,
      ...STACK_META[sid],
      count: matched.length,
      holds: matched.filter((r) => r.bucket === 'HOLD' || r.bucket === 'EXPIRED').length,
      usd: matched.reduce((sum, r) => sum + r.f.event.amount_usd, 0),
    }
  })

  // Radar blip geometry (cx=150, cy=150, rMax=120): well-separated sectors & explicit label anchors — zero overlap or clipping
  const BLIP_POS: Record<CaseId, { deg: number; r: number; tx: number; ty: number; anchor: 'start' | 'middle' | 'end' }> = {
    C01: { deg: -158, r: 54, tx: 0, ty: -12, anchor: 'middle' },
    C02: { deg: -14, r: 84, tx: 0, ty: 19, anchor: 'middle' },
    C03: { deg: 108, r: 54, tx: 0, ty: 19, anchor: 'middle' },
    C04: { deg: -100, r: 96, tx: 10, ty: 4, anchor: 'start' },
  }
  const blips = data.rows.map((r) => {
    const st = CASE_STACK[r.id]
    const pos = BLIP_POS[r.id]
    const rad = (pos.deg * Math.PI) / 180
    const tone = r.bucket === 'CLEAR' ? 'success' : r.bucket === 'REVIEW' ? 'info' : r.v.cls === 'NON_2165_ESTATE_HOLD' ? 'warning' : 'error'
    return {
      id: r.id,
      stack: st,
      name: r.f.client.display_name,
      stackNote: CASE_STACK_NOTE[r.id],
      amount: usdCompact(r.f.event.amount_usd),
      x: 150 + Math.cos(rad) * pos.r,
      y: 150 + Math.sin(rad) * pos.r,
      tx: pos.tx,
      ty: pos.ty,
      anchor: pos.anchor,
      tone,
      dimmed: stackFilter !== 'all' && stackFilter !== st,
    }
  })

  const regimeNote =
    activeRegime === 'DUAL_REG_BD_CA'
      ? 'Dual · BD + CA (earliest clock binds)'
      : activeRegime === 'BROKER_DEALER_FINRA'
        ? 'BD · FINRA (55 bd max)'
        : 'RIA · CA (25 bd cap, no self-ext)'

  return (
    <article className="lin-dash" data-testid="dashboard">
      <header className="lin-dash-head">
        <div>
          <h2 className="lin-title">Operations Overview</h2>
          <p className="lin-sub">
            Household-level triage, NYSE business-day deadlines, and FINRA-gated approvals — built to replace flat single-account alert queues.
          </p>
        </div>
        <span className="lin-chip" data-wash="info" data-testid="dash-regime">
          {regimeNote}
        </span>
      </header>

      {/* At-a-glance live KPI strip */}
      <section className="lin-kpis" aria-label="Queue summary">
        <div className="lin-kpi" data-testid="kpi-exposure">
          <span className="lin-kpi-k">Pending exposure</span>
          <strong className="lin-kpi-v lin-num">{usdCompact(data.pendingUsd)}</strong>
          <span className="lin-kpi-sub">
            {data.openCount} open case{data.openCount === 1 ? '' : 's'}
            {data.rollupUsd > 0 ? ` · +${usdCompact(data.rollupUsd)} rollup` : ''}
          </span>
        </div>
        <button type="button" className="lin-kpi lin-kpi-btn" data-tone={data.expiredCount > 0 ? 'error' : 'warning'} data-testid="kpi-holds" onClick={() => setFilter((f) => (f === 'holds' ? 'all' : 'holds'))}>
          <span className="lin-kpi-k">Holds &amp; escalations</span>
          <strong className="lin-kpi-v lin-num">{data.holdsCount}</strong>
          <span className="lin-kpi-sub">
            {data.expiredCount > 0 ? `${data.expiredCount} expired · ` : ''}Filter alerts to holds →
          </span>
        </button>
        <button type="button" className="lin-kpi lin-kpi-btn" data-tone="success" data-testid="kpi-routine" onClick={() => setFilter((f) => (f === 'routine' ? 'all' : 'routine'))}>
          <span className="lin-kpi-k">Routine / approved</span>
          <strong className="lin-kpi-v lin-num">
            {data.reviewCount} / {data.approvedCount}
          </strong>
          <span className="lin-kpi-sub">Filter alerts to routine →</span>
        </button>
        {data.nextBinding ? (
          <button
            type="button"
            className="lin-kpi lin-kpi-btn"
            data-testid="kpi-next"
            onPointerEnter={(e) => showHover(data.nextBinding!.caseId, e, data.nextBinding!.label)}
            onPointerMove={(e) => showHover(data.nextBinding!.caseId, e, data.nextBinding!.label)}
            onPointerLeave={clearHover}
            onFocus={(e) => showHover(data.nextBinding!.caseId, e, data.nextBinding!.label)}
            onBlur={clearHover}
            onClick={() => onOpenCase(data.nextBinding!.caseId)}
          >
            <span className="lin-kpi-k">Next statutory deadline</span>
            <strong className="lin-kpi-v lin-num">{shortMd(data.nextBinding.date)}</strong>
            <span className="lin-kpi-sub">{data.nextBinding.label} →</span>
          </button>
        ) : (
          <div className="lin-kpi" data-testid="kpi-next">
            <span className="lin-kpi-k">Next statutory deadline</span>
            <strong className="lin-kpi-v lin-num">None dated</strong>
            <span className="lin-kpi-sub">
              {data.holdsCount > 0 ? `${data.holdsCount} hold${data.holdsCount === 1 ? '' : 's'} with no dated clock` : 'All holds cleared'}
            </span>
          </div>
        )}
      </section>

      {/* Cross-CRM Unified Surveillance Radar — solves multi-custodian, multi-CRM silo friction */}
      <section className="lin-dash-card lin-radar-card" aria-labelledby="dash-radar-h" data-testid="cross-crm-radar">
        <div className="lin-dash-card-head">
          <div className="lin-radar-head-copy">
            <h3 className="lin-h" id="dash-radar-h">
              <Layers size={14} strokeWidth={1.8} aria-hidden="true" />
              Cross-CRM surveillance radar
            </h3>
            <span className="lin-h-meta">Unified view across Fidelity, Schwab &amp; Raymond James (sample feeds)</span>
          </div>
          <div className="lin-seg-inline lin-alert-filters" role="group" aria-label="Filter by custodian / CRM">
            <button type="button" className="mode-opt" aria-pressed={stackFilter === 'all'} data-testid="stack-all" onClick={() => setStackFilter('all')}>
              All stacks ({data.rows.length})
            </button>
            {stackCounts.map((st) => (
              <button
                key={st.id}
                type="button"
                className="mode-opt"
                aria-pressed={stackFilter === st.id}
                data-testid={`stack-${st.id}`}
                onClick={() => setStackFilter(st.id)}
              >
                {st.short} ({st.count})
              </button>
            ))}
          </div>
        </div>
        <div className="lin-radar-grid">
          <div className="lin-radar-stage">
            <div className="lin-radar-disc" aria-hidden="true" />
            <svg viewBox="-26 -24 352 348" className="lin-radar-svg" role="img" aria-label="Cases plotted by custodian / CRM stack">
              <circle cx="150" cy="150" r="120" className="lin-r-ring" />
              <circle cx="150" cy="150" r="82" className="lin-r-ring" />
              <circle cx="150" cy="150" r="46" className="lin-r-ring lin-r-ring-hot" />
              <line x1="150" y1="150" x2="150" y2="30" className="lin-r-axis" transform="rotate(-75 150 150)" />
              <line x1="150" y1="150" x2="150" y2="30" className="lin-r-axis" transform="rotate(45 150 150)" />
              <line x1="150" y1="150" x2="150" y2="30" className="lin-r-axis" transform="rotate(165 150 150)" />
              <text x="58" y="16" textAnchor="end" className="lin-r-lbl">Fidelity</text>
              <text x="256" y="48" textAnchor="start" className="lin-r-lbl">Schwab</text>
              <text x="150" y="294" textAnchor="middle" className="lin-r-lbl">Raymond James</text>
              <text x="150" y="153" textAnchor="middle" className="lin-r-core">URGENT</text>
              {blips.map((b) => (
                <g
                  key={b.id}
                  className="lin-r-blip"
                  data-tone={b.tone}
                  data-dim={b.dimmed || undefined}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open ${b.id} ${b.name} (${b.stackNote}, ${b.amount})`}
                  onPointerEnter={(e) => showHover(b.id, e)}
                  onPointerMove={(e) => showHover(b.id, e)}
                  onPointerLeave={clearHover}
                  onFocus={(e) => showHover(b.id, e)}
                  onBlur={clearHover}
                  onClick={() => onOpenCase(b.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenCase(b.id) } }}
                >
                  <circle cx={b.x} cy={b.y} r="12" className="lin-r-halo" />
                  <circle cx={b.x} cy={b.y} r="5.5" className="lin-r-dot" />
                  <text x={b.x + b.tx} y={b.y + b.ty} textAnchor={b.anchor} className="lin-r-tag">
                    {b.id} · {b.amount}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className="lin-stack-list">
            {stackCounts.map((st) => (
              <button
                key={st.id}
                type="button"
                className="lin-stack-row"
                data-active={stackFilter === st.id || undefined}
                onClick={() => setStackFilter((cur) => (cur === st.id ? 'all' : st.id))}
              >
                <div className="lin-stack-top">
                  <strong>{st.label}</strong>
                  <span className="lin-num">{usdCompact(st.usd)}</span>
                </div>
                <div className="lin-stack-sub">
                  <span>{st.crm}</span>
                  <span className="lin-num" data-hot={st.holds > 0 || undefined}>
                    {st.holds > 0 ? `${st.holds} hold${st.holds > 1 ? 's' : ''}` : 'Routine only'} · {st.count} case{st.count > 1 ? 's' : ''}
                  </span>
                </div>
              </button>
            ))}
            <p className="lin-note">
              Different advisors run different custodial &amp; CRM stacks — silos hide household structuring, cross-custodian holds, and conflicting statutory clocks. Click any sector or blip to isolate or drill in.
            </p>
          </div>
        </div>
      </section>

      {/* Calendar + Upcoming alerts */}
      <div className="lin-dash-split">
        <section className="lin-dash-card" aria-labelledby="dash-cal-h" data-testid="dash-calendar">
          <div className="lin-dash-card-head">
            <h3 className="lin-h" id="dash-cal-h">
              <Calendar size={14} strokeWidth={1.8} aria-hidden="true" />
              Statutory &amp; closing calendar (Dec 2026 – Jan 2027)
            </h3>
            <span className="lin-h-meta">NYSE business days · holidays skipped</span>
          </div>
          <div className="lin-cal-agenda" aria-label="Upcoming compliance deadlines list">
            {WEEKS.flat().map((dt) => {
              const holiday = HOLIDAY_MAP.get(dt)
              const dayEvents = visibleEvents.filter((e) => e.date === dt)
              if (!holiday && dayEvents.length === 0 && dt !== data.todayDate) return null
              return (
                <div key={dt} className="lin-ag-row" data-today={dt === data.todayDate || undefined} data-closed={!!holiday || undefined}>
                  <div className="lin-ag-date lin-num">
                    <span>{shortMd(dt)}</span>
                    {dt === data.todayDate && <span className="lin-cal-today">Today</span>}
                  </div>
                  <div className="lin-ag-items">
                    {holiday && <span className="lin-cal-hol">NYSE closed · {holiday}</span>}
                    {dayEvents.map((ev, i) => (
                      <button
                        key={`${ev.caseId}-${i}`}
                        type="button"
                        className="lin-cal-ev"
                        data-tone={ev.tone}
                        onPointerEnter={(e) => showHover(ev.caseId, e, ev.tip)}
                        onPointerMove={(e) => showHover(ev.caseId, e, ev.tip)}
                        onPointerLeave={clearHover}
                        onFocus={(e) => showHover(ev.caseId, e, ev.tip)}
                        onBlur={clearHover}
                        onClick={() => onOpenCase(ev.caseId)}
                      >
                        {ev.tip.replace(/^C0(\d) /, 'C0$1 · ')}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="lin-cal-grid" role="table" aria-label="Upcoming compliance deadlines">
            <div className="lin-cal-dow" role="row">
              {WEEK_DAYS.map((d) => (
                <span key={d} role="columnheader">
                  {d}
                </span>
              ))}
            </div>
            {WEEKS.map((week, wi) => (
              <div key={wi} className="lin-cal-week" role="row">
                {week.map((dt) => {
                  const holiday = HOLIDAY_MAP.get(dt)
                  const dayEvents = visibleEvents.filter((e) => e.date === dt)
                  const isToday = dt === data.todayDate
                  const closed = !isBusinessDay(dt)
                  return (
                    <div
                      key={dt}
                      role="cell"
                      className="lin-cal-day"
                      data-today={isToday || undefined}
                      data-closed={closed || undefined}
                      title={holiday ? `${formatDateInt(dt)} · NYSE closed (${holiday})` : formatDateInt(dt)}
                    >
                      <span className="lin-cal-num lin-num">
                        {shortMd(dt)}
                        {isToday && <span className="lin-cal-today">Today</span>}
                      </span>
                      {holiday && <span className="lin-cal-hol">{holiday.replace(' Day', '').replace('Martin Luther King Jr.', 'MLK')}</span>}
                      {dayEvents.map((ev, i) => (
                        <button
                          key={`${ev.caseId}-${i}`}
                          type="button"
                          className="lin-cal-ev"
                          data-tone={ev.tone}
                          onPointerEnter={(e) => showHover(ev.caseId, e, ev.tip)}
                          onPointerMove={(e) => showHover(ev.caseId, e, ev.tip)}
                          onPointerLeave={clearHover}
                          onFocus={(e) => showHover(ev.caseId, e, ev.tip)}
                          onBlur={clearHover}
                          onClick={() => onOpenCase(ev.caseId)}
                        >
                          {ev.label}
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </section>

        <section className="lin-dash-card" aria-labelledby="dash-alerts-h" data-testid="dash-alerts">
          <div className="lin-dash-card-head">
            <h3 className="lin-h" id="dash-alerts-h">
              <AlertTriangle size={14} strokeWidth={1.8} aria-hidden="true" />
              Upcoming alerts
            </h3>
            <div className="lin-seg-inline lin-alert-filters" role="group" aria-label="Filter alerts">
              {([
                ['all', 'All'],
                ['holds', 'Holds'],
                ['deadlines', 'Clocks'],
                ['routine', 'Routine'],
              ] as const).map(([id, label]) => (
                <button key={id} type="button" className="mode-opt" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <ul className="lin-alerts">
            {visibleAlerts.map((a) => (
              <li key={a.id} className="lin-alert" data-tone={a.severity}>
                <button
                  type="button"
                  className="lin-alert-btn"
                  onPointerEnter={(e) => showHover(a.caseId, e, a.tab ? `Opens ${a.tab} tab` : undefined)}
                  onPointerMove={(e) => showHover(a.caseId, e, a.tab ? `Opens ${a.tab} tab` : undefined)}
                  onPointerLeave={clearHover}
                  onFocus={(e) => showHover(a.caseId, e, a.tab ? `Opens ${a.tab} tab` : undefined)}
                  onBlur={clearHover}
                  onClick={() => onOpenCase(a.caseId, a.tab)}
                >
                  <span className="lin-alert-ic" aria-hidden="true">
                    {a.severity === 'success' ? (
                      <CheckCircle2 size={14} />
                    ) : a.severity === 'error' ? (
                      <ShieldAlert size={14} />
                    ) : (
                      <Clock size={14} />
                    )}
                  </span>
                  <span className="lin-alert-body">
                    <span className="lin-alert-top">
                      <strong>{a.title}</strong>
                      <span className="lin-num lin-alert-when">{a.when}</span>
                    </span>
                    <span className="lin-alert-detail">{a.detail}</span>
                    <span className="lin-alert-meta">
                      <span className="lin-gchk-rule">{a.rule}</span>
                      <span>{a.role}</span>
                    </span>
                  </span>
                  <ChevronRight size={14} aria-hidden="true" className="lin-alert-arrow" />
                </button>
              </li>
            ))}
            {visibleAlerts.length === 0 && <li className="lin-note">No alerts match this filter.</li>}
          </ul>
        </section>
      </div>

      {/* Priority Triage Queue (Household-level, ranked by statutory risk) */}
      <section className="lin-dash-card" aria-labelledby="dash-queue-h" data-testid="dash-queue">
        <div className="lin-dash-card-head">
          <h3 className="lin-h" id="dash-queue-h">
            Priority queue <span className="lin-h-meta">ranked by statutory urgency, not arrival time</span>
          </h3>
        </div>
        <div className="lin-triage-scroll">
          <table className="lin-triage">
            <thead>
              <tr>
                <th scope="col">Case</th>
                <th scope="col">Status</th>
                <th scope="col" className="lin-diff-amt">Amount</th>
                <th scope="col">Primary signal / why it&apos;s queued</th>
                <th scope="col" className="lin-triage-prog">Checks</th>
                <th scope="col">Role needed</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r) => (
                <tr
                  key={r.id}
                  onPointerEnter={(e) => showHover(r.id, e)}
                  onPointerMove={(e) => showHover(r.id, e)}
                  onPointerLeave={clearHover}
                  onClick={() => onOpenCase(r.id)}
                  data-testid={`triage-${r.id}`}
                >
                  <th scope="row">
                    <button type="button" className="lin-triage-link" onClick={(e) => { e.stopPropagation(); onOpenCase(r.id) }}>
                      <span className="lin-num lin-case-id">{r.id}</span> {r.f.client.display_name}
                    </button>
                    <span className="lin-triage-stack">{CASE_STACK_NOTE[r.id]}</span>
                  </th>
                  <td>
                    <span className="lin-chip" data-wash={r.bucket === 'CLEAR' ? 'success' : r.bucket === 'REVIEW' ? 'warning' : 'error'}>
                      {BUCKET_LABEL[r.bucket]}
                    </span>
                  </td>
                  <td className="lin-diff-amt lin-num">
                    {usdCompact(r.f.event.amount_usd)}
                    {r.agg && <span className="lin-triage-rollup">+{usdCompact(r.agg.aggregate_usd)}</span>}
                  </td>
                  <td className="lin-triage-why">
                    {r.bucket === 'CLEAR' && r.s.released
                      ? `Approved ${r.v.dateOfBd(r.s.released.sim_bd)}`
                      : r.bucket === 'REJECTED'
                        ? 'Rejected'
                        : `${r.offline ? 'Identity check offline · ' : ''}${
                            r.v.cls === 'SPECIFIED_ADULT_EXPLOITATION_HOLD'
                              ? `Age 78 · 72h/48h contact delta · 11d WY LLC${r.mult ? ` · ${r.mult.toFixed(1)}× typical` : ''}`
                              : r.v.cls === 'NON_2165_ESTATE_HOLD'
                                ? 'Deceased 9d · 2021 beneficiary vs. 2024 will conflict'
                                : r.v.cls === 'ATO_FRAUD_OPS_HOLD'
                                  ? 'Email/phone/address changed 48h · LOA signature mismatch'
                                  : 'Closing documented 6 wks ago · zero contact changes in 180d'
                          }`}
                  </td>
                  <td className="lin-triage-prog lin-num">
                    {r.done}/{r.total}
                  </td>
                  <td>{r.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <CaseHoverCard
        target={hover}
        info={Object.fromEntries(
          data.rows.map((r) => [
            r.id,
            { stackNote: CASE_STACK_NOTE[r.id], done: r.done, total: r.total, bucket: r.bucket, role: r.role, offline: r.offline, tampered: !r.chainOk },
          ]),
        ) as Record<CaseId, HoverCaseInfo>}
      />
    </article>
  )
}
