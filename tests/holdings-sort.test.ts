import { describe, expect, it } from 'vitest'
import { nextSort, sortHoldings } from '../app/utils/holdings-sort'
import type { PortfolioItem } from '../shared/types'
import type { RebalanceLine } from '../shared/utils/rebalance'

const item = (symbol: string, over: Partial<PortfolioItem> = {}): PortfolioItem => ({
  name: symbol,
  symbol,
  exchange: 'NSE',
  isin: null,
  target: 25,
  qty: 10,
  sellableQty: 10,
  price: 100,
  priceSource: 'live',
  tickSize: 0.05,
  value: 1000,
  currentPct: 25,
  driftPct: 0,
  avgPrice: null,
  pnl: null,
  dayChangePct: null,
  ...over,
})

const line = (symbol: string, delta: number, price: number, afterPct: number): RebalanceLine => ({
  symbol, target: 25, price, qty: 0, newQty: delta, delta, side: delta > 0 ? 'BUY' : delta < 0 ? 'SELL' : null,
  amount: Math.abs(delta) * price, beforePct: 0, afterPct,
})

const symbols = (xs: PortfolioItem[]) => xs.map(x => x.symbol)

describe('nextSort', () => {
  it('cycles natural direction → reversed → off', () => {
    expect(nextSort(null, 'value')).toEqual({ key: 'value', dir: 'desc' })
    expect(nextSort({ key: 'value', dir: 'desc' }, 'value')).toEqual({ key: 'value', dir: 'asc' })
    expect(nextSort({ key: 'value', dir: 'asc' }, 'value')).toBeNull()
  })
  it('starts names A→Z and switching column restarts the cycle', () => {
    expect(nextSort(null, 'name')).toEqual({ key: 'name', dir: 'asc' })
    expect(nextSort({ key: 'value', dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'asc' })
  })
})

describe('sortHoldings', () => {
  const items = [
    item('LT', { name: 'Larsen & Toubro', value: 500, driftPct: -2 }),
    item('360ONE', { name: '360 One Wam', value: 900, driftPct: 3 }),
    item('KIMS', { name: 'Krishna Institute', value: 500, driftPct: 0.5 }),
    item('NEW', { name: 'new listing', price: null, value: 0, driftPct: -25 }),
  ]

  it('keeps portfolio order with no sort, and never mutates the input', () => {
    const before = symbols(items)
    expect(symbols(sortHoldings(items, null))).toEqual(before)
    sortHoldings(items, { key: 'value', dir: 'desc' })
    expect(symbols(items)).toEqual(before)
  })

  it('sorts numbers both ways, ties in portfolio order', () => {
    expect(symbols(sortHoldings(items, { key: 'value', dir: 'desc' }))).toEqual(['360ONE', 'LT', 'KIMS', 'NEW'])
    expect(symbols(sortHoldings(items, { key: 'value', dir: 'asc' }))).toEqual(['NEW', 'LT', 'KIMS', '360ONE'])
  })

  it('sorts names case-insensitively with numbers in order', () => {
    expect(symbols(sortHoldings(items, { key: 'name', dir: 'asc' }))).toEqual(['360ONE', 'KIMS', 'LT', 'NEW'])
  })

  it('puts unpriced stocks last in either direction', () => {
    expect(symbols(sortHoldings(items, { key: 'price', dir: 'desc' })).at(-1)).toBe('NEW')
    expect(symbols(sortHoldings(items, { key: 'price', dir: 'asc' })).at(-1)).toBe('NEW')
  })

  it('sorts trades by signed amount: biggest buy first, biggest sell last', () => {
    const lines = new Map([
      ['LT', line('LT', 3, 100, 26)],
      ['360ONE', line('360ONE', -5, 100, 22)],
      ['NEW', line('NEW', 1, 1000, 4)],
    ])
    expect(symbols(sortHoldings(items, { key: 'trade', dir: 'desc' }, lines))).toEqual(['NEW', 'LT', 'KIMS', '360ONE'])
    // KIMS has no line, so no "after" value: last
    expect(symbols(sortHoldings(items, { key: 'after', dir: 'asc' }, lines))).toEqual(['NEW', '360ONE', 'LT', 'KIMS'])
  })
})
