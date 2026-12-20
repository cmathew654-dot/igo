import { describe, it, expect } from 'vitest'
import type { AdapterMode, CaseId, CaseState, Regime, ReviewerAction, StampedAction } from '../types'
import { CASES } from '../fixtures/cases'
import { mockAdapter } from '../signal/mockAdapter'
import { initialState, reducer } from '../state/reducer'
import { derive } from '../ui/view'
import { ADAPTER_SLOTS, CELL_SHORT, adapterReadout, adapterTicks, aggregateLabel, buildConveyor, gateBucket, outflowBars, sliceTree, usdCompact, buildFlowGraph, buildMatrix, buildTelemetry, checkSteps, suggestRationale, type MatrixCell } from './model'

const run = (s: CaseState, ...a: StampedAction[]) => a.reduce(reducer, s)
const R = 'Reviewed against the case file.'

async function withSignal(id: CaseId, mode: AdapterMode = CASES[id].default_adapter_mode, regime: Regime = 'DUAL_REG_BD_CA') {
  const response = await mockAdapter.request(CASES[id].signal_request, mode)
  return run(initialState(id, { regime }), { type: 'SIGNAL_RECEIVED', response })
}

const cells = (s: CaseState, chainOk = true) => {
  const m: Record<string, MatrixCell> = {}
  for (const c of buildMatrix(derive(s), chainOk)) for (const x of c.cells) m[x.id] = x
  return m
}

describe('buildMatrix', () => {
  it('C01 DUAL initial: 2165 fires, 15630.1 is N/A, notices wait for the hold, release blocked', async () => {
    const s = await withSignal('C01')
    const m = buildMatrix(derive(s), true)
    expect(m.map((c) => c.title)).toEqual(['Rules triggered', 'Notices (2 bd)', 'Initial hold (15 bd)', 'Extensions', 'Agency reports', 'Release checks'])
    const c = cells(s)
    expect(c['trig-FINRA_2165'].state).toBe('DUE')
    expect(c['trig-CA_WIC_15630_1'].state).toBe('N/A_REGIME')
    expect(c['rep-soc342'].state).toBe('N/A_REGIME')
    for (const id of ['finra2165_notify_parties', 'finra2165_notify_tc', 'ca15630_2_notify_parties', 'ca15630_2_notify_agencies']) {
      expect(c[id].state).toBe('NOT_STARTED')
      expect(c[id].sub).toContain('starts at hold')
    }
    expect(c.finra2165_hold_expiry.actions[0].label).toBe('Place hold')
    expect(c.approve.state).toBe('BLOCKED')
    expect(c.approve.label).toBe('Approve Wire')
  })

  it('C01 STANDALONE_RIA_CA: FINRA extension cells are N/A_REGIME', async () => {
    const c = cells(await withSignal('C01', 'ANOMALY', 'STANDALONE_RIA_CA'))
    expect(c['ext-internal'].state).toBe('N/A_REGIME')
    expect(c['ext-agency'].state).toBe('N/A_REGIME')
    expect(c['ext-ca'].state).toBe('NOT_STARTED')
  })

  it('C01 after a hold: Dual shows CA cap binds; FINRA-only gates +30 behind +10', async () => {
    const sDual = run(await withSignal('C01'), { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: R })
    const cDual = cells(sDual)
    expect(cDual.finra2165_hold_expiry.state).toBe('DUE')
    expect(cDual['ext-internal']).toMatchObject({ state: 'BLOCKED', sub: 'CA cap binds (15 bd)', actions: [] })
    expect(cDual['ext-agency']).toMatchObject({ state: 'BLOCKED', sub: 'CA cap binds (25 bd)', actions: [] })
    expect(cDual['ext-ca'].state).toBe('AVAILABLE')
    expect(cDual.approve.actions.map((a) => a.label)).toContain('Escalate to CCO')

    const s = run(await withSignal('C01', 'ANOMALY', 'BROKER_DEALER_FINRA'), { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: R })
    let c = cells(s)
    expect(c['ext-internal'].state).toBe('AVAILABLE')
    expect(c['ext-agency'].state).toBe('BLOCKED')
    c = cells(run(s, { type: 'EXTEND_INTERNAL_REVIEW', rationale: R }))
    expect(c['ext-internal'].state).toBe('CLEARED')
    expect(c['ext-agency'].state).toBe('BLOCKED')
    c = cells(run(s, { type: 'EXTEND_INTERNAL_REVIEW', rationale: R }, { type: 'LOG_AGENCY_REPORT', agency: 'APS', rationale: R }))
    expect(c['ext-agency'].state).toBe('AVAILABLE')
  })

  it('C03 (age 54): FINRA 2165 is EXEMPT and the firm ATO hold cell is present', async () => {
    const c = cells(await withSignal('C03'))
    expect(c['trig-FINRA_2165'].state).toBe('EXEMPT')
    expect(c['trig-FINRA_2165'].why).toContain('54')
    expect(c.finra2165_notify_parties.state).toBe('EXEMPT')
    expect(c['firm-ato-hold'].rule_id).toBe('FIRM_ATO_PROCEDURE')
    expect(c['firm-ato-hold'].state).toBe('DUE')
  })

  it('C02: estate hold counts missing docs and each gate is a Release Gate cell', async () => {
    const s = await withSignal('C02')
    let c = cells(s)
    expect(c['firm-estate-hold'].sub).toBe('4 of 4 docs missing')
    for (const g of CASES.C02.gates) expect(c[`gate-${g.id}`].state).toBe('BLOCKED')
    expect(c['gate-death_certificate'].actions[0].label).toBe('Mark on file')
    c = cells(run(s, { type: 'CLEAR_GATE', gate_id: 'death_certificate', rationale: R }))
    expect(c['firm-estate-hold'].sub).toBe('3 of 4 docs missing')
    expect(c['gate-death_certificate'].state).toBe('CLEARED')
  })

  it('C04 offline: Identity check offline blocks and Approve is disabled by the reducer', async () => {
    const s = run(await withSignal('C04', 'OFFLINE'), { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' })
    const c = cells(s)
    expect(c.signal.label).toBe('Identity check offline')
    expect(c.signal.state).toBe('BLOCKED')
    expect(c.approve.state).toBe('BLOCKED')
    const approve = c.approve.actions.find((a) => a.label === 'Approve')!
    const r = checkSteps(s, approve.steps)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('IDENTITY_SIGNAL_UNAVAILABLE')
  })

  it('C04 clean: after the escrow callback, Approve is DUE and enabled for a principal', async () => {
    const s0 = await withSignal('C04', 'CLEAN')
    expect(cells(s0).approve.state).toBe('BLOCKED')
    const s = run(s0, { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R }, { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' })
    const c = cells(s)
    expect(c.approve.state).toBe('DUE')
    expect(checkSteps(s, c.approve.actions.find((a) => a.label === 'Approve')!.steps)).toEqual({ ok: true })
  })

  it('C01 with the TC notice suppressed shows SUPPRESSED', async () => {
    const s = run(
      await withSignal('C01'),
      { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' },
      { type: 'PLACE_HOLD', rationale: R },
      { type: 'SUPPRESS_TC_NOTICE', rationale: 'Sister named by client as the person pushing the wire.' },
    )
    expect(cells(s).finra2165_notify_tc.state).toBe('SUPPRESSED')
  })

  it('a broken chain blocks the Ledger chain cell and Approve', async () => {
    const s = run(await withSignal('C04', 'CLEAN'), { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R })
    const c = cells(s, false)
    expect(c.chain.state).toBe('BLOCKED')
    expect(c.approve.state).toBe('BLOCKED')
    expect(c.approve.why).toContain('Audit log')
  })

  it('Suppress TC needs a typed rationale; an ops analyst is refused by role', async () => {
    const s = run(await withSignal('C01'), { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: R })
    const sup = cells(s).finra2165_notify_tc.actions.find((a) => a.label === 'Suppress TC')!
    const r = checkSteps(s, sup.steps.map((x) => ({ ...x, rationale: 'too short' })))
    expect(r.ok === false && r.reason).toBe('RATIONALE_TOO_SHORT')
    const ops = run(s, { type: 'SET_ROLE', role: 'OPS_ANALYST' })
    const r2 = checkSteps(ops, cells(ops).finra2165_notify_tc.actions.find((a) => a.label === 'Suppress TC')!.steps.map((x) => ({ ...x, rationale: 'x'.repeat(30) })))
    expect(r2.ok === false && r2.reason).toBe('ROLE_NOT_AUTHORIZED')
  })
})

describe('suggestRationale', () => {
  it('C01 Place hold names the amount, the beneficiary and the multiple', async () => {
    const s = await withSignal('C01')
    const why = suggestRationale('PLACE_HOLD', CASES.C01, s)
    expect(why).toContain('$185,000')
    expect(why).toContain('Crestline Advisory LLC')
    expect(why).toContain('18.5×')
    expect(why).toContain('carrier swap flagged')
  })

  it('every action type gets a non-empty, case-specific suggestion for every case', async () => {
    const types: ReviewerAction['type'][] = [
      'ACK_RULE', 'CLEAR_GATE', 'PLACE_HOLD', 'NOTIFY_AUTHORIZED_PARTIES', 'NOTIFY_TRUSTED_CONTACT', 'SUPPRESS_TC_NOTICE', 'EXTEND_INTERNAL_REVIEW',
      'LOG_AGENCY_REPORT', 'EXTEND_AGENCY_REPORTED', 'LOG_CA_AGENCY_EXTENSION_REQUEST', 'FILE_WRITTEN_REPORT', 'CCO_ESCALATE', 'APPROVE_RELEASE',
    ]
    for (const id of ['C01', 'C02', 'C03', 'C04'] as CaseId[]) {
      const f = CASES[id]
      for (const s of [initialState(id), await withSignal(id), await withSignal(id, 'OFFLINE')]) {
        for (const t of types) {
          const why = suggestRationale(t, f, s, { gate_id: f.gates[0].id, agency: 'APS', rule_id: 'FINRA_2165' })
          expect(why.trim().length, `${id} ${t}`).toBeGreaterThanOrEqual(20)
          expect(why, `${id} ${t}`).not.toMatch(/undefined|null|NaN/)
        }
      }
    }
  })
})

describe('buildFlowGraph', () => {
  it('C01: four nodes, money goes direct from delta to dest (Trusted Contact is a side notification)', async () => {
    const s = await withSignal('C01')
    const g = buildFlowGraph(CASES.C01, s)
    expect(g.nodes.map((n) => n.kind)).toEqual(['client', 'delta', 'trusted_contact', 'destination'])
    expect(g.nodes[0].label).toBe('Arthur Halstead, 78')
    expect(g.nodes[1].label).toBe('Email + mobile changed 72h / 48h')
    const money = g.links.find((l) => l.to === 'dest')!
    expect(money.from).toBe('client')
    expect(money.weight).toBe(18.5)
    expect(money.tone).toBe('danger')
    expect(money.anomaly).toBe(true)
    expect(g.links.find((l) => l.to === 'tc')!.from).toBe('delta')
    expect(g.links.find((l) => l.id === 'client-delta')!.tone).toBe('danger')
  })

  it('C01 structuring: keeps requested $185K plus three prior cross-account transfers totalling $139,700', async () => {
    const s = run(await withSignal('C01'), { type: 'TOGGLE_STRUCTURING', on: true })
    const money = buildFlowGraph(CASES.C01, s).links.filter((l) => l.to === 'dest')
    expect(money).toHaveLength(4)
    expect(money[0].id).toBe('money')
    const priors = money.slice(1)
    expect(priors.map((l) => l.label)).toEqual([
      'Individual ••4821 · ACH · $48,500',
      'Traditional IRA ••1190 · Wire · $49,200',
      'Revocable Trust ••7704 · Wire · $42,000',
    ])
    expect(priors.reduce((t, l) => t + l.weight * 10_000, 0)).toBeCloseTo(139_700)
    expect(buildTelemetry(derive(s), { ok: true }).rolling_5bd_aggregate_usd).toBe(139_700)
  })

  it('C02: no Trusted Contact node; client reads deceased', async () => {
    const g = buildFlowGraph(CASES.C02, await withSignal('C02'))
    expect(g.nodes.some((n) => n.kind === 'trusted_contact')).toBe(false)
    expect(g.nodes[0].sub).toBe('deceased 9d ago')
    expect(g.links.find((l) => l.to === 'dest')!.from).toBe('client')
  })
})

describe('buildConveyor and buildTelemetry', () => {
  it('C04 released moves to the cleared side', async () => {
    const s = run(
      await withSignal('C04', 'CLEAN'),
      { type: 'CLEAR_GATE', gate_id: 'escrow_callback', rationale: R },
      { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' },
      { type: 'APPROVE_RELEASE', rationale: R },
    )
    const blocks = buildConveyor([{ f: CASES.C01, s: await withSignal('C01') }, { f: CASES.C04, s }], 'C04')
    expect(blocks[1]).toMatchObject({ case_id: 'C04', side: 'cleared', desk: 'CLEARED_APPROVED', tone: 'ok', active: true })
    expect(blocks[0]).toMatchObject({ side: 'pending', tone: 'danger', multiple: 18.5, active: false })
  })

  it('telemetry reads blockers, signal, deadline and chain', async () => {
    const s = run(await withSignal('C01'), { type: 'SET_ROLE', role: 'REGISTERED_PRINCIPAL_24' }, { type: 'PLACE_HOLD', rationale: R })
    const t = buildTelemetry(derive(s), { ok: false, broken_seq: 3 })
    expect(t.blocking_gates).toBeGreaterThan(0)
    expect(t.signal_status).toBe('OK')
    expect(t.latency_ms).toBe(412)
    expect(t.next_deadline).toMatch(/^\w{3} \w{3} \d+, 2026 · 1:00 PM PT$/)
    expect(t).toMatchObject({ chain_valid: false, broken_seq: 3 })
  })
})

describe('matrix short labels', () => {
  it('every fixture gate has a short label of at most 24 characters', () => {
    for (const f of Object.values(CASES))
      for (const g of f.gates) expect(CELL_SHORT[`gate-${g.id}`]?.length ?? 99, g.id).toBeLessThanOrEqual(24)
  })
})

describe('analytics row', () => {
  const on = (s: CaseState) => run(s, { type: 'TOGGLE_STRUCTURING', on: true })

  it('compact USD keeps K/M readable', () => {
    expect([0, 10_000, 49_000, 147_000, 185_000, 1_420_000].map(usdCompact)).toEqual(['$0', '$10K', '$49K', '$147K', '$185K', '$1.42M'])
  })

  it('C01 strip label: $0 prior plus today, then the cross-account transfers', async () => {
    const s = await withSignal('C01')
    const off = aggregateLabel(buildTelemetry(derive(s), { ok: true }))
    expect(`${off.prior} · ${off.req}`).toBe('Prior 5-bd: $0 · +$185K today')
    expect(off.sim).toBeNull()
    const sim = aggregateLabel(buildTelemetry(derive(on(s)), { ok: true }))
    expect(`${sim.prior} ${sim.sim} · ${sim.req}`).toBe('Prior 5-bd: $139.7K (3 transfers · 3 accounts) · +$185K today')
  })

  it('outflow bars: C01 on one linear scale, the sim aggregate flagged; C02 has no median', async () => {
    const s = await withSignal('C01')
    const a = outflowBars(CASES.C01, s)
    expect(a.bars.map((b) => [b.id, b.usd, b.sim])).toEqual([['median', 10_000, false], ['request', 185_000, false], ['rolling', 0, false]])
    expect(a.bars[1].frac).toBe(1)
    expect(a.bars[0].frac).toBeCloseTo(10 / 185)
    expect(a.multiple).toBe(18.5)
    const b = outflowBars(CASES.C01, on(s))
    expect(b.bars[2]).toMatchObject({ usd: 139_700, sim: true })
    expect(b.bars[2].frac).toBeCloseTo(139.7 / 185)
    const c = outflowBars(CASES.C02, await withSignal('C02'))
    expect(c.bars[0]).toMatchObject({ usd: null, frac: 0 })
    expect(c.multiple).toBeNull()
  })

  it('gate buckets', () => {
    expect(gateBucket('MANUAL_HOLD_PENDING')).toBe('HOLD')
    expect(gateBucket('HOLD_EXT_AGENCY')).toBe('HOLD')
    expect(gateBucket('ESCALATED_BLOCKED')).toBe('HOLD')
    expect(gateBucket('INTAKE')).toBe('REVIEW')
    expect(gateBucket('FAST_PATH_REVIEW')).toBe('REVIEW')
    expect(gateBucket('CLEARED_APPROVED')).toBe('CLEAR')
    expect(gateBucket('EXPIRED_LOCKED')).toBe('EXPIRED')
  })

  it('slice tree: largest first, alternating direction, weights sum', () => {
    const t = sliceTree([{ id: 'C01', w: 185 }, { id: 'C02', w: 640 }, { id: 'C03', w: 1420 }, { id: 'C04', w: 310 }], (x) => x.w)
    const flat = (n: typeof t, depth = 0): string[] =>
      'leaf' in n ? [`${depth}:${n.leaf.id}:${n.weight}`] : [`${depth}:${n.dir}:${n.weight}`, ...n.kids.flatMap((k) => flat(k, depth + 1))]
    expect(flat(t)).toEqual(['0:row:2555', '1:C03:1420', '1:col:1135', '2:C02:640', '2:row:495', '3:C04:310', '3:C01:185'])
  })

  it('adapter ticks are a pure function of the mode; offline times out the latest slots', async () => {
    for (const m of ['ANOMALY', 'CLEAN'] as const) expect(adapterTicks(m)).toEqual(Array(ADAPTER_SLOTS).fill('OK'))
    const off = adapterTicks('OFFLINE')
    expect(off).toHaveLength(ADAPTER_SLOTS)
    expect(off.slice(0, 18).every((t) => t === 'OK')).toBe(true)
    expect(off.slice(18).every((t) => t === 'TIMEOUT')).toBe(true)
    expect(adapterTicks('OFFLINE')).toEqual(off)
    expect(adapterReadout('OFFLINE', (await withSignal('C04', 'OFFLINE')).signal)).toBe('OFFLINE · 2500 ms · UNKNOWN')
    expect(adapterReadout('ANOMALY', (await withSignal('C01')).signal)).toBe('ANOMALY · 412 ms · HIGH')
    expect(adapterReadout('CLEAN', null)).toBe('CLEAN · PENDING')
  })
})
