import { describe, expect, it } from 'vitest'
import type { CaseClass } from '../types'
import { DRAFT_BANNER, availableDrafts, renderDraft, type DraftKind } from './templates'
import { ctx, fixture, rule, state } from './testCtx'

const KINDS: DraftKind[] = ['CLIENT_HOLD_NOTICE', 'TC_CALL_SCRIPT', 'COMPLIANCE_MEMO', 'SOC342_WORKSHEET']
const CLASSES: CaseClass[] = ['SPECIFIED_ADULT_EXPLOITATION_HOLD', 'NON_2165_ESTATE_HOLD', 'ATO_FRAUD_OPS_HOLD', 'ADULT_65_PLUS_INFO_ONLY']
const RAW_UTC = /\d{2}:\d{2}(:\d{2})?(\.\d+)?Z\b/

const estateCtx = () =>
  ctx('NON_2165_ESTATE_HOLD', {
    fixture: fixture({ id: 'C02', title: 'Estate distribution request', client: { ...fixture().client, deceased_days_ago: 40 } }),
    // even if a 2165 rule leaks into ctx, the estate notice must not cite it
    rules: [rule('FINRA_2165', 'FINRA Rule 2165'), rule('FIRM_ESTATE_PROCEDURE', 'Firm Estate Procedure EP-7', { source_url: '' })],
  })

describe('drafts', () => {
  it('every draft carries the banner and never shows raw UTC', () => {
    for (const c of CLASSES) {
      for (const k of KINDS) {
        const d = renderDraft(k, ctx(c))
        expect(d.banner).toBe(DRAFT_BANNER)
        expect(d.kind).toBe(k)
        const all = [d.title, d.body, d.not_applicable_reason ?? ''].join('\n')
        if (d.applicable) expect(d.body.startsWith(DRAFT_BANNER)).toBe(true)
        expect(all).not.toMatch(RAW_UTC)
        expect(all).not.toContain('UTC')
      }
    }
  })

  it('exploitation hold notice cites the governing rules, amount and PT time', () => {
    const d = renderDraft('CLIENT_HOLD_NOTICE', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD'))
    expect(d.applicable).toBe(true)
    expect(d.body).toContain('FINRA Rule 2165')
    expect(d.body).toContain('15630.2')
    expect(d.body).toContain('$185,000')
    expect(d.body).toContain('PT')
  })

  it('estate notice is pending Counsel review, lists open documents, no 2165, no ownership claims', () => {
    const d = renderDraft('CLIENT_HOLD_NOTICE', estateCtx())
    expect(d.applicable).toBe(true)
    expect(d.body).toContain('pending Counsel review of governing documents')
    expect(d.body).toContain('Letters testamentary')
    expect(d.body).not.toContain('Certified death certificate') // already received
    expect(d.body).not.toContain('2165')
    for (const p of ['is entitled', 'are entitled', 'belongs to', 'belong to', 'legal owner', 'rightful', 'beneficial owner']) {
      expect(d.body.toLowerCase()).not.toContain(p)
    }
  })

  it('ATO notice never uses the new contact details', () => {
    const d = renderDraft('CLIENT_HOLD_NOTICE', ctx('ATO_FRAUD_OPS_HOLD'))
    expect(d.applicable).toBe(true)
    expect(d.body).toContain('before the recent changes')
    expect(d.body).not.toContain('(628) 555-0199')
    expect(d.body).not.toContain('ahalstead.new@example.net')
  })

  it('info-only class has no hold notice', () => {
    const d = renderDraft('CLIENT_HOLD_NOTICE', ctx('ADULT_65_PLUS_INFO_ONLY'))
    expect(d.applicable).toBe(false)
    expect(d.not_applicable_reason).toMatch(/no hold/i)
  })

  it('TC script: purpose stated, no balances; not applicable when suppressed or no contact', () => {
    const ok = renderDraft('TC_CALL_SCRIPT', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD'))
    expect(ok.applicable).toBe(true)
    expect(ok.body).toContain('Dana Halstead')
    expect(ok.body).toMatch(/trusted contact/i)
    expect(ok.body).not.toContain('$1,840,000')

    const sup = renderDraft(
      'TC_CALL_SCRIPT',
      ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD', {
        state: state({ tc: { status: 'SUPPRESSED', rationale: 'Daughter is listed as wire beneficiary contact', by: 'REGISTERED_PRINCIPAL_24', sim_bd: 1 } }),
      }),
    )
    expect(sup.applicable).toBe(false)
    expect(sup.not_applicable_reason).toContain('reasonably believed')
    expect(sup.not_applicable_reason).toContain('Daughter is listed as wire beneficiary contact')

    const none = renderDraft('TC_CALL_SCRIPT', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD', { fixture: fixture({ trusted_contact: null }) }))
    expect(none.applicable).toBe(false)
    expect(availableDrafts(ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD', { fixture: fixture({ trusted_contact: null }) }))).not.toContain('TC_CALL_SCRIPT')
  })

  it('SOC 342 worksheet only with a CA WIC rule, and says it is a worksheet', () => {
    const yes = renderDraft('SOC342_WORKSHEET', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD'))
    expect(yes.applicable).toBe(true)
    expect(yes.body).toContain('worksheet to prepare the official form')
    const no = renderDraft('SOC342_WORKSHEET', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD', { rules: [rule('FINRA_2165', 'FINRA Rule 2165')] }))
    expect(no.applicable).toBe(false)
    expect(availableDrafts(ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD', { rules: [rule('FINRA_2165', 'FINRA Rule 2165')] }))).not.toContain('SOC342_WORKSHEET')
  })

  it('memo carries red flags, rule matrix, obligations and the signal snapshot or the unavailable marker', () => {
    const d = renderDraft('COMPLIANCE_MEMO', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD'))
    expect(d.body).toContain('Counterparty entity is 21 days old')
    expect(d.body).toContain('FINRA Rule 2165 (version 2022-03-17)')
    expect(d.body).toContain('Fri Dec 18, 2026')
    expect(d.body).toContain('R_PHONE_NEW')
    expect(d.body).toContain('INITIAL')
    const off = renderDraft('COMPLIANCE_MEMO', ctx('SPECIFIED_ADULT_EXPLOITATION_HOLD', { state: state({ signal: null }) }))
    expect(off.body).toContain('IDENTITY_SIGNAL_UNAVAILABLE — MANUAL_REVIEW_REQUIRED')
  })
})
