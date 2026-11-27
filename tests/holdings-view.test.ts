import { describe, expect, it } from 'vitest'
import { holdingRows, holdingsSummary, nextHoldingSort, sortHoldingRows } from '../app/utils/holdings-view'
import type { HoldingView } from '../shared/types'

const h = (symbol: string, qty: number, avgPrice: number, ltp: number, closePrice: number | null): HoldingView =>
  ({ symbol, exchange: 'NSE', name: null, inPortfolio: true, qty, t1Qty: 0, avgPrice, ltp, closePrice })

// Figures from a real Kite holdings screen.
const ONE = h('360ONE', 200, 1203.30, 1221.90, 1210.04)
const DEEPAK = h('DEEPAKNTR', 140, 1749.51, 1543.25, 1521.80)

describe('holdingRows', () => {
  it('matches Kite: invested, current value, P&L, net and day change', () => {
    const [r] = holdingRows([ONE])
    expect(r!.invested).toBeCloseTo(240660)
    expect(r!.curValue).toBeCloseTo(244380)
    expect(r!.pnl).toBeCloseTo(3720)
    expect(r!.netChgPct).toBeCloseTo(1.55, 2)
    expect(r!.dayChgPct).toBeCloseTo(0.98, 2)
    expect(r!.dayPnl).toBeCloseTo(200 * (1221.90 - 1210.04))
  })

  it('shows a loss as negative', () => {
    const [r] = holdingRows([DEEPAK])
    expect(r!.pnl).toBeCloseTo(-28876.4, 0)
    expect(r!.netChgPct).toBeCloseTo(-11.79, 2)
  })

  it('leaves day change empty without a previous close', () => {
    const [r] = holdingRows([h('X', 1, 10, 11, null)])
    expect(r!.dayPnl).toBeNull()
    expect(r!.dayChgPct).toBeNull()
  })
})

describe('holdingsSummary', () => {
  it('totals the rows and works out percentages against cost and yesterday', () => {
    const rows = holdingRows([ONE, DEEPAK, h('X', 1, 10, 11, null)])
    const s = holdingsSummary(rows)
    expect(s.invested).toBeCloseTo(240660 + 244931.4 + 10)
    expect(s.curValue).toBeCloseTo(244380 + 216055 + 11)
    expect(s.pnl).toBeCloseTo(s.curValue - s.invested)
    expect(s.pnlPct).toBeCloseTo((s.pnl / s.invested) * 100)
    const day = 200 * (1221.90 - 1210.04) + 140 * (1543.25 - 1521.80)
    expect(s.dayPnl).toBeCloseTo(day)
    expect(s.dayPnlPct).toBeCloseTo((day / (200 * 1210.04 + 140 * 1521.80)) * 100)
  })
})

describe('sorting', () => {
  const rows = holdingRows([ONE, DEEPAK, h('AAA', 1, 10, 11, null)])
  it('cycles natural → reversed → off', () => {
    expect(nextHoldingSort(null, 'pnl')).toEqual({ key: 'pnl', dir: 'desc' })
    expect(nextHoldingSort({ key: 'pnl', dir: 'desc' }, 'pnl')).toEqual({ key: 'pnl', dir: 'asc' })
    expect(nextHoldingSort({ key: 'pnl', dir: 'asc' }, 'pnl')).toBeNull()
    expect(nextHoldingSort(null, 'symbol')).toEqual({ key: 'symbol', dir: 'asc' })
  })
  it('sorts by P&L and puts missing day change last', () => {
    expect(sortHoldingRows(rows, { key: 'pnl', dir: 'desc' }).map(r => r.symbol)).toEqual(['360ONE', 'AAA', 'DEEPAKNTR'])
    expect(sortHoldingRows(rows, { key: 'dayChgPct', dir: 'asc' }).map(r => r.symbol).at(-1)).toBe('AAA')
  })
})
