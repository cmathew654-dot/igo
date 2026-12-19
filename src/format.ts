import type { DateInt } from './types'

const DAY_MS = 86_400_000

const instantPT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

// A DateInt is a calendar date, not an instant, so it is formatted in UTC to avoid a day shift.
const calendarDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

const usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/** 'Wed, Dec 16, 2026, 2:10 PM' -> 'Wed Dec 16, 2026 · 2:10 PM PT' */
export function formatIsoPT(iso: string): string {
  const p = Object.fromEntries(instantPT.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.weekday} ${p.month} ${p.day}, ${p.year} · ${p.hour}:${p.minute} ${p.dayPeriod} PT`
}

/** 'Thu Dec 17, 2026' */
export function formatDateInt(d: DateInt): string {
  const p = Object.fromEntries(calendarDate.formatToParts(new Date(d * DAY_MS)).map((x) => [x.type, x.value]))
  return `${p.weekday} ${p.month} ${p.day}, ${p.year}`
}

export const usd = (n: number): string => usdFmt.format(n)
