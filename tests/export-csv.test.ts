import { describe, expect, it } from 'vitest'
import { buildRebalanceCsv } from '../app/utils/export-csv'
import type { PortfolioItem, PortfolioResponse } from '../shared/types'
import type { RebalancePlan } from '../shared/utils/rebalance'

const item = (symbol: string, over: Partial<PortfolioItem> = {}): PortfolioItem => ({
  name: symbol, symbol, exchange: 'NSE', isin: null, target: 50, qty: 10, sellableQty: 10, price: 100,
  priceSource: 'live', tickSize: 0.05, value: 1000, currentPct: 50, driftPct: 0, avgPrice: null, pnl: null, dayChangePct: null,
  ...over,
})

const items = [item('LT', { name: 'Larsen & Toubro, Ltd' }), item('NEW', { qty: 0, sellableQty: 0, value: 0, price: null, priceSource: 'none', currentPct: 0, driftPct: -50 })]
const portfolio: PortfolioResponse = {
  portfolioName: 'Core', items, totalValue: 1000, availableCash: 5000, fetchedAt: '2026-11-27T04:00:00.000Z',
  market: { open: true, label: 'Open' }, tradingAllowed: true,
  ignored: { count: 1, value: 4000, holdings: [{ symbol: 'SBIN', exchange: 'NSE', qty: 5, sellableQty: 5, price: 800, value: 4000 }] },
  holdings: [],
}
const plan: RebalancePlan = {
  lines: [
    { symbol: 'LT', target: 50, price: 100, qty: 10, newQty: 8, delta: -2, side: 'SELL', amount: 200, beforePct: 100, afterPct: 48 },
    { symbol: 'NEW', target: 50, price: 250, qty: 0, newQty: 4, delta: 4, side: 'BUY', amount: 1000, beforePct: 0, afterPct: 52 },
  ],
  sells: 200, buys: 1000, extraCash: 796, leftover: 0, valueBefore: 1796, valueAfter: 1796, driftBefore: 50, driftAfter: 2, tradeCount: 2,
}

describe('buildRebalanceCsv', () => {
  const csv = buildRebalanceCsv({
    portfolio, items, plan,
    outside: { orders: [{ symbol: 'SBIN', qty: 1, price: 800, amount: 800 }], gross: 800, net: 796 },
    settings: { extraCash: 0, mode: 'full', minTradeValue: 0, cashBufferPct: 0.5 },
    planningPrice: i => (i.symbol === 'NEW' ? 250 : i.price),
    sortLabel: 'Portfolio order',
    pins: { NEW: 4 },
  })
  const rows = csv.split('\r\n')

  it('writes portfolio rows in the given order, quoting commas', () => {
    expect(rows[0]).toMatch(/^Section,Name,Symbol,Qty/)
    expect(rows[1]).toBe('Portfolio,"Larsen & Toubro, Ltd",LT,10,10,100,live,1000,50,50,1296,0,SELL,2,200,8,48,')
  })

  it('marks manually priced rows and includes their trades', () => {
    expect(rows[2]).toBe('Portfolio,NEW,NEW,0,0,250,manual,0,0,50,1296,-50,BUY,4,1000,4,52,yes')
  })

  it('adds the picked outside holdings as sells', () => {
    expect(rows[3]).toBe('Outside portfolio (selling),,SBIN,5,5,800,live,4000,,,,,SELL,1,800,4,,yes')
  })

  it('ends with the planner inputs and totals', () => {
    expect(csv).toContain('Cash buffer %,0.5')
    expect(csv).toContain('Outside sells: net of buffer (added to planner cash),796')
    expect(csv).toContain('Plan: total sells incl. outside,1000')
    expect(csv).toContain('Plan: trades,3')
  })
})
