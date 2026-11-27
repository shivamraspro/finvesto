import type { PortfolioItem } from '../../shared/types'
import type { RebalanceLine } from '../../shared/utils/rebalance'

export type SortKey = 'name' | 'qty' | 'price' | 'value' | 'allocation' | 'drift' | 'trade' | 'after'
export type SortDir = 'asc' | 'desc'
export interface HoldingsSort { key: SortKey, dir: SortDir }

export const SORT_LABELS: Record<SortKey, string> = {
  name: 'Stock',
  qty: 'Qty',
  price: 'Price',
  value: 'Value',
  allocation: 'Allocation',
  drift: 'Drift',
  trade: 'Trade',
  after: 'After',
}

/** Columns that only exist while a plan has trades. */
export const PLAN_KEYS: SortKey[] = ['trade', 'after']

/** Names read A→Z first; numbers read biggest first. */
export const firstDir = (key: SortKey): SortDir => (key === 'name' ? 'asc' : 'desc')

/** Header click: natural direction → reversed → back to portfolio order (null). */
export function nextSort(current: HoldingsSort | null, key: SortKey): HoldingsSort | null {
  if (current?.key !== key) return { key, dir: firstDir(key) }
  if (current.dir === firstDir(key)) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return null
}

function sortValue(item: PortfolioItem, key: SortKey, line: RebalanceLine | undefined): string | number | null {
  switch (key) {
    case 'name': return item.name
    case 'qty': return item.qty
    case 'price': return item.price
    case 'value': return item.value
    case 'allocation': return item.target
    case 'drift': return item.driftPct
    // Signed rupee amount: buys positive, sells negative, no trade 0.
    case 'trade': return line ? line.delta * line.price : 0
    case 'after': return line?.afterPct ?? null
  }
}

/**
 * Sorted copy of `items`. Missing values (e.g. an unpriced stock) always go last,
 * and ties keep portfolio order so the list never jumps around.
 */
export function sortHoldings(
  items: PortfolioItem[],
  sort: HoldingsSort | null,
  lines: Map<string, RebalanceLine> = new Map(),
): PortfolioItem[] {
  if (!sort) return items.slice()
  const sign = sort.dir === 'asc' ? 1 : -1
  return items
    .map((item, i) => ({ item, i, v: sortValue(item, sort.key, lines.get(item.symbol)) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1
      const c = typeof a.v === 'string'
        ? a.v.localeCompare(b.v as string, 'en-IN', { sensitivity: 'base', numeric: true })
        : a.v - (b.v as number)
      return c === 0 ? a.i - b.i : c * sign
    })
    .map(r => r.item)
}
