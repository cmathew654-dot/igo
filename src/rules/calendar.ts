import type { CaseFixture, DateInt } from '../types'
import { formatDateInt, formatIsoPT } from '../format'

const DAY_MS = 86_400_000

export const CALENDAR_LABEL = 'Business days: NYSE calendar (Fedwire-only closures flagged)'

/** 4:00 PM ET processing cutoff, expressed in Pacific Time (Intl handles PST/PDT). */
export const CUTOFF_HOUR_PT = 13

export const toDateInt = (iso: string): DateInt => Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / DAY_MS
export const toIso = (d: DateInt): string => new Date(d * DAY_MS).toISOString().slice(0, 10)
/** 0 = Sunday … 6 = Saturday. Day 0 (1970-01-01) was a Thursday. */
export const weekday = (d: DateInt): number => (((d + 4) % 7) + 7) % 7

export interface Holiday {
  date: DateInt
  iso: string
  name: string
  nyse: boolean
  fedwire: boolean
}

const RAW: Array<[string, string, boolean, boolean]> = [
  ['2026-01-01', "New Year's Day", true, true],
  ['2026-01-19', 'Martin Luther King Jr. Day', true, true],
  ['2026-02-16', "Presidents' Day", true, true],
  ['2026-04-03', 'Good Friday', true, false],
  ['2026-05-25', 'Memorial Day', true, true],
  ['2026-06-19', 'Juneteenth', true, true],
  ['2026-07-03', 'Independence Day (observed; Fedwire open)', true, false],
  ['2026-09-07', 'Labor Day', true, true],
  ['2026-10-12', 'Columbus Day (Fedwire only)', false, true],
  ['2026-11-11', 'Veterans Day (Fedwire only)', false, true],
  ['2026-11-26', 'Thanksgiving Day', true, true],
  ['2026-12-25', 'Christmas Day', true, true],
  ['2027-01-01', "New Year's Day", true, true],
  ['2027-01-18', 'Martin Luther King Jr. Day', true, true],
  ['2027-02-15', "Presidents' Day", true, true],
  ['2027-03-26', 'Good Friday', true, false],
  ['2027-05-31', 'Memorial Day', true, true],
  ['2027-06-18', 'Juneteenth (observed; Fedwire open)', true, false],
  ['2027-07-05', 'Independence Day (observed)', true, true],
  ['2027-09-06', 'Labor Day', true, true],
  ['2027-10-11', 'Columbus Day (Fedwire only)', false, true],
  ['2027-11-11', 'Veterans Day (Fedwire only)', false, true],
  ['2027-11-25', 'Thanksgiving Day', true, true],
  ['2027-12-24', 'Christmas Day (observed; Fedwire open)', true, false],
]

export const HOLIDAYS: Holiday[] = RAW.map(([iso, name, nyse, fedwire]) => ({ date: toDateInt(iso), iso, name, nyse, fedwire }))

const NYSE_CLOSED = new Set(HOLIDAYS.filter((h) => h.nyse).map((h) => h.date))
const FED_CLOSED = new Set(HOLIDAYS.filter((h) => h.fedwire).map((h) => h.date))

// shortcut: dates outside 2026–2027 skip weekends only; extend HOLIDAYS before using other years.
export const isBusinessDay = (d: DateInt): boolean => weekday(d) !== 0 && weekday(d) !== 6 && !NYSE_CLOSED.has(d)

export const isFedwireClosed = (d: DateInt): boolean => weekday(d) === 0 || weekday(d) === 6 || FED_CLOSED.has(d)

export function nextBusinessDay(d: DateInt): DateInt {
  let x = d + 1
  while (!isBusinessDay(x)) x++
  return x
}

export function addBusinessDays(d: DateInt, n: number): DateInt {
  let x = d
  for (let i = 0; i < n; i++) x = nextBusinessDay(x)
  return x
}

const ptParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export interface Day0 {
  day0: DateInt
  after_cutoff: boolean
  note: string
}

export function effectiveDay0(requested_at_utc: string): Day0 {
  const p = Object.fromEntries(ptParts.formatToParts(new Date(requested_at_utc)).map((x) => [x.type, x.value]))
  const ptDate = toDateInt(`${p.year}-${p.month}-${p.day}`)
  const after_cutoff = Number(p.hour) >= CUTOFF_HOUR_PT
  const received = `Received ${formatIsoPT(requested_at_utc)}`
  let day0 = ptDate
  let note: string
  if (!isBusinessDay(ptDate)) {
    day0 = nextBusinessDay(ptDate)
    note = `${received}, a non-business day — treated as received ${formatDateInt(day0)}.`
  } else if (after_cutoff) {
    day0 = nextBusinessDay(ptDate)
    note = `${received}, after the 1:00 PM PT cutoff — treated as received ${formatDateInt(day0)}.`
  } else {
    note = `${received}, before the 1:00 PM PT cutoff — Day 0 = ${formatDateInt(day0)}.`
  }
  return { day0, after_cutoff, note: `${note} Day 1 = ${formatDateInt(nextBusinessDay(day0))}.` }
}

/** Calendar date of business day `bd`, counted from a fixture's Day 0 or from an explicit Day 0. */
export function dayOf(from: CaseFixture | DateInt, bd: number): DateInt {
  const day0 = typeof from === 'number' ? from : effectiveDay0(from.event.requested_at_utc).day0
  return addBusinessDays(day0, bd)
}

/** ISO instant stamped at 9:30 AM PT on the case's simulated business day (never a weekend wall-clock mismatch). */
export function simIsoUtc(from: CaseFixture | DateInt, bd: number): string {
  const d = dayOf(from, bd)
  const iso = toIso(d)
  const offset = Number(ptParts.formatToParts(new Date(`${iso}T17:30:00Z`)).find((x) => x.type === 'hour')?.value) === 9 ? '17:30:00.000Z' : '16:30:00.000Z'
  return `${iso}T${offset}`
}
