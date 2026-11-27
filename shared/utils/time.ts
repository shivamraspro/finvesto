import type { MarketStatus } from '../types'

const IST_OFFSET_MIN = 330 // UTC+05:30, no DST
const MARKET_OPEN_MIN = 9 * 60 + 15
const MARKET_CLOSE_MIN = 15 * 60 + 30
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Wall-clock parts of `date` in IST. */
export function istParts(date: Date) {
  const ist = new Date(date.getTime() + IST_OFFSET_MIN * 60_000)
  return {
    day: ist.getUTCDay(),
    minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  }
}

/** The next 06:00 IST strictly after `now`; Kite access tokens expire then. */
export function nextKiteTokenExpiry(now = new Date()): Date {
  // 06:00 IST == 00:30 UTC
  const expiry = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 30))
  if (expiry.getTime() <= now.getTime()) expiry.setUTCDate(expiry.getUTCDate() + 1)
  return expiry
}

/**
 * NSE cash-market session check (Mon–Fri 09:15–15:30 IST).
 * Exchange holidays are not known here; Kite rejects orders on those days.
 */
export function marketStatus(now = new Date()): MarketStatus {
  const { day, minutes } = istParts(now)
  const weekday = day >= 1 && day <= 5
  if (weekday && minutes >= MARKET_OPEN_MIN && minutes < MARKET_CLOSE_MIN) {
    return { open: true, label: 'Open till 15:30' }
  }
  let nextDay = day
  if (!weekday || minutes >= MARKET_CLOSE_MIN) {
    do nextDay = (nextDay + 1) % 7
    while (nextDay === 0 || nextDay === 6)
  }
  const when = nextDay === day ? 'today' : DAY_NAMES[nextDay]
  return { open: false, label: `Closed · opens ${when} 09:15` }
}
