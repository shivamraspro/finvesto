import { describe, expect, it } from 'vitest'
import { buildPortfolio, type HoldingRow } from '../server/utils/portfolio'
import type { UserPortfolio } from '../server/utils/portfolio-config'

const holding = (over: Partial<HoldingRow> & Pick<HoldingRow, 'tradingsymbol'>): HoldingRow => ({
  exchange: 'NSE',
  isin: `INE${over.tradingsymbol.padEnd(9, '0').slice(0, 9)}`,
  quantity: 0,
  t1_quantity: 0,
  used_quantity: 0,
  last_price: 0,
  average_price: 0,
  pnl: 0,
  day_change_percentage: 0,
  ...over,
})

const portfolio: UserPortfolio = {
  name: 'Core',
  holdings: [
    { name: 'Infosys', symbol: 'INFY', exchange: 'NSE', target: 50 },
    { name: 'Renamed Co', symbol: 'NEWNAME', exchange: 'NSE', target: 30, isin: 'INE000000001' },
    { name: 'Titan', symbol: 'TITAN', exchange: 'NSE', target: 20 },
  ],
}

describe('buildPortfolio', () => {
  const holdings = [
    holding({ tradingsymbol: 'INFY', quantity: 8, t1_quantity: 2, used_quantity: 3, last_price: 1500, average_price: 1400, pnl: 1000 }),
    holding({ tradingsymbol: 'OLDNAME', isin: 'INE000000001', quantity: 10, last_price: 600 }),
    holding({ tradingsymbol: 'SBIN', quantity: 5, last_price: 800 }),
    holding({ tradingsymbol: 'SOLDOUT', quantity: 0, last_price: 100 }),
  ]

  it('matches by ISIN first, then by symbol, and prices unheld stocks from the dump', () => {
    const built = buildPortfolio(portfolio, holdings, (_, symbol) => (symbol === 'TITAN' ? { lastPrice: 3400, tickSize: 0.1 } : undefined))
    const [infy, renamed, titan] = built.items

    expect(infy).toMatchObject({ qty: 10, sellableQty: 7, price: 1500, priceSource: 'live', value: 15_000 })
    expect(renamed).toMatchObject({ qty: 10, price: 600, value: 6000, isin: 'INE000000001' })
    expect(titan).toMatchObject({ qty: 0, price: 3400, priceSource: 'prev_close', value: 0, tickSize: 0.1, pnl: null })

    expect(built.totalValue).toBe(21_000)
    expect(infy!.currentPct).toBeCloseTo((15_000 / 21_000) * 100)
    expect(infy!.driftPct).toBeCloseTo(infy!.currentPct - 50)
  })

  it('reports unmatched holdings as ignored, skipping zero-quantity rows', () => {
    const built = buildPortfolio(portfolio, holdings, () => undefined)
    expect(built.ignored).toEqual({ count: 1, value: 4000, holdings: [{ symbol: 'SBIN', exchange: 'NSE', qty: 5, sellableQty: 5, price: 800, value: 4000 }] })
  })

  it('marks a stock with no price source as unpriced', () => {
    const built = buildPortfolio(portfolio, holdings, () => undefined)
    expect(built.items[2]).toMatchObject({ price: null, priceSource: 'none', value: 0 })
  })

  it('handles an account with none of the portfolio held', () => {
    const built = buildPortfolio(portfolio, [], () => ({ lastPrice: 100, tickSize: 0.05 }))
    expect(built.totalValue).toBe(0)
    expect(built.items.every(i => i.currentPct === 0)).toBe(true)
  })
})
