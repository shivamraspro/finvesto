import type { HoldingView } from '../../shared/types'

export interface HoldingRowView extends HoldingView {
  invested: number
  curValue: number
  pnl: number
  /** (LTP − avg cost) / avg cost, percent. */
  netChgPct: number | null
  /** Today's P&L: qty × (LTP − previous close). */
  dayPnl: number | null
  /** (LTP − previous close) / previous close, percent. */
  dayChgPct: number | null
}

export interface HoldingsSummary {
  invested: number
  curValue: number
  pnl: number
  pnlPct: number | null
  dayPnl: number
  dayPnlPct: number | null
}

/** Kite's holdings columns, computed the same way Kite shows them. */
export function holdingRows(holdings: HoldingView[]): HoldingRowView[] {
  return holdings.map((h) => {
    const invested = h.qty * h.avgPrice
    const curValue = h.qty * h.ltp
    const close = h.closePrice && h.closePrice > 0 ? h.closePrice : null
    return {
      ...h,
      invested,
      curValue,
      pnl: curValue - invested,
      netChgPct: h.avgPrice > 0 ? ((h.ltp - h.avgPrice) / h.avgPrice) * 100 : null,
      dayPnl: close ? h.qty * (h.ltp - close) : null,
      dayChgPct: close ? ((h.ltp - close) / close) * 100 : null,
    }
  })
}

export function holdingsSummary(rows: HoldingRowView[]): HoldingsSummary {
  const invested = rows.reduce((s, r) => s + r.invested, 0)
  const curValue = rows.reduce((s, r) => s + r.curValue, 0)
  const dayRows = rows.filter(r => r.dayPnl != null)
  const dayPnl = dayRows.reduce((s, r) => s + r.dayPnl!, 0)
  // Day % is against yesterday's value of the same holdings.
  const prevValue = dayRows.reduce((s, r) => s + (r.curValue - r.dayPnl!), 0)
  return {
    invested,
    curValue,
    pnl: curValue - invested,
    pnlPct: invested > 0 ? ((curValue - invested) / invested) * 100 : null,
    dayPnl,
    dayPnlPct: prevValue > 0 ? (dayPnl / prevValue) * 100 : null,
  }
}

export type HoldingSortKey = 'symbol' | 'qty' | 'avgPrice' | 'ltp' | 'invested' | 'curValue' | 'pnl' | 'netChgPct' | 'dayChgPct'
export interface HoldingSort { key: HoldingSortKey, dir: 'asc' | 'desc' }

/** Header click: natural direction (A→Z, or biggest first) → reversed → unsorted. */
export function nextHoldingSort(current: HoldingSort | null, key: HoldingSortKey): HoldingSort | null {
  const first = key === 'symbol' ? 'asc' : 'desc'
  if (current?.key !== key) return { key, dir: first }
  if (current.dir === first) return { key, dir: first === 'asc' ? 'desc' : 'asc' }
  return null
}

/** Sorted copy; missing values last, ties in the original order. */
export function sortHoldingRows(rows: HoldingRowView[], sort: HoldingSort | null): HoldingRowView[] {
  if (!sort) return rows.slice()
  const sign = sort.dir === 'asc' ? 1 : -1
  return rows
    .map((r, i) => ({ r, i, v: r[sort.key] as string | number | null }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) return a.v === b.v ? a.i - b.i : a.v == null ? 1 : -1
      const c = typeof a.v === 'string' ? a.v.localeCompare(b.v as string, 'en-IN', { numeric: true }) : a.v - (b.v as number)
      return c === 0 ? a.i - b.i : c * sign
    })
    .map(x => x.r)
}
