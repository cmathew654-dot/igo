import { describe, it, expect } from 'vitest'
import { CALENDAR_LABEL, HOLIDAYS, isBusinessDay, isFedwireClosed, addBusinessDays, effectiveDay0, toDateInt, toIso, weekday } from './calendar'
import { formatIsoPT } from '../format'

const d = (iso: string) => toDateInt(iso)

describe('calendar', () => {
  it('skips weekends', () => {
    expect(isBusinessDay(d('2026-12-19'))).toBe(false) // Sat
    expect(isBusinessDay(d('2026-12-20'))).toBe(false) // Sun
    expect(toIso(addBusinessDays(d('2026-12-18'), 1))).toBe('2026-12-21') // Fri + 1 = Mon
  })

  it('closes all 20 NYSE holidays and keeps Columbus / Veterans Day open', () => {
    const nyse = HOLIDAYS.filter((h) => h.nyse)
    expect(nyse).toHaveLength(20)
    for (const h of nyse) {
      expect(weekday(h.date)).toBeGreaterThanOrEqual(1)
      expect(weekday(h.date)).toBeLessThanOrEqual(5)
      expect(isBusinessDay(h.date)).toBe(false)
    }
    for (const iso of ['2026-10-12', '2026-11-11', '2027-10-11', '2027-11-11']) {
      const h = HOLIDAYS.find((x) => x.iso === iso)
      expect(h).toMatchObject({ nyse: false, fedwire: true })
      expect(isBusinessDay(d(iso))).toBe(true)
    }
  })

  it('keeps Fedwire open on the Saturday-observance Fridays NYSE closes', () => {
    for (const iso of ['2026-07-03', '2027-06-18', '2027-12-24']) {
      expect(isBusinessDay(d(iso))).toBe(false)
      expect(isFedwireClosed(d(iso))).toBe(false)
    }
    expect(isFedwireClosed(d('2026-10-12'))).toBe(true)
    expect(CALENDAR_LABEL).toBe('Business days: NYSE calendar (Fedwire-only closures flagged)')
  })

  it('closes Good Friday (NYSE only)', () => {
    expect(isBusinessDay(d('2026-04-03'))).toBe(false)
    expect(isBusinessDay(d('2027-03-26'))).toBe(false)
    expect(HOLIDAYS.find((h) => h.iso === '2026-04-03')).toMatchObject({ nyse: true, fedwire: false })
  })

  it('handles leap years outside the table', () => {
    expect(toIso(d('2028-02-29'))).toBe('2028-02-29')
    expect(toIso(addBusinessDays(d('2028-02-28'), 1))).toBe('2028-02-29')
  })

  it('applies the 1:00 PM PT cutoff in December (PST)', () => {
    const before = effectiveDay0('2026-12-16T20:59:00.000Z') // 12:59 PM PST
    const at = effectiveDay0('2026-12-16T21:00:00.000Z') // 1:00 PM PST
    expect(toIso(before.day0)).toBe('2026-12-16')
    expect(before.after_cutoff).toBe(false)
    expect(toIso(at.day0)).toBe('2026-12-17')
    expect(at.after_cutoff).toBe(true)
  })

  it('a 1:01 PM PT request rolls Day 0 to the next business day; 12:59 PM stays', () => {
    expect(toIso(effectiveDay0('2026-12-16T21:01:00.000Z').day0)).toBe('2026-12-17') // 1:01 PM PST Wed
    expect(toIso(effectiveDay0('2026-12-18T21:01:00.000Z').day0)).toBe('2026-12-21') // 1:01 PM PST Fri -> Mon
    expect(toIso(effectiveDay0('2026-12-18T20:59:00.000Z').day0)).toBe('2026-12-18') // 12:59 PM PST Fri
  })

  it('applies the 1:00 PM PT cutoff in July (PDT)', () => {
    const before = effectiveDay0('2026-07-15T19:59:00.000Z') // 12:59 PM PDT
    const at = effectiveDay0('2026-07-15T20:00:00.000Z') // 1:00 PM PDT
    expect(toIso(before.day0)).toBe('2026-07-15')
    expect(toIso(at.day0)).toBe('2026-07-16')
    expect(at.after_cutoff).toBe(true)
  })

  it('rolls a weekend request to the next business day', () => {
    const r = effectiveDay0('2026-12-19T18:00:00.000Z') // Sat 10 AM PST
    expect(toIso(r.day0)).toBe('2026-12-21')
    expect(r.after_cutoff).toBe(false)
  })

  it('writes the Case 01 note in plain PT', () => {
    const r = effectiveDay0('2026-12-16T22:10:00.000Z')
    expect(r.note).toBe(
      'Received Wed Dec 16, 2026 · 2:10 PM PT, after the 1:00 PM PT cutoff — treated as received Thu Dec 17, 2026. Day 1 = Fri Dec 18, 2026.',
    )
  })

  it('formatIsoPT never shows UTC or Z and ends with PT', () => {
    for (const iso of ['2026-12-16T22:10:00.000Z', '2026-07-15T20:00:00.000Z', '2027-01-01T00:00:00.000Z']) {
      const s = formatIsoPT(iso)
      expect(s).not.toMatch(/Z|UTC/)
      expect(s.endsWith('PT')).toBe(true)
    }
  })
})
