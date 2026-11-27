import { describe, expect, it } from 'vitest'
import { planOutsideSells } from '../shared/utils/outside-sells'
import type { IgnoredHolding } from '../shared/types'

const h = (symbol: string, qty: number, sellableQty: number, price: number): IgnoredHolding =>
  ({ symbol, exchange: 'NSE', qty, sellableQty, price, value: qty * price })

describe('planOutsideSells', () => {
  const holdings = [h('SBIN', 10, 10, 800), h('PLEDGED', 20, 5, 100), h('DEAD', 4, 4, 0)]

  it('sells nothing when nothing is picked', () => {
    expect(planOutsideSells(holdings, {})).toEqual({ orders: [], gross: 0, net: 0 })
  })

  it('clamps to sellable quantity and whole shares', () => {
    const plan = planOutsideSells(holdings, { SBIN: 3.7, PLEDGED: 50 })
    expect(plan.orders).toEqual([
      { symbol: 'SBIN', qty: 3, price: 800, amount: 2400 },
      { symbol: 'PLEDGED', qty: 5, price: 100, amount: 500 },
    ])
    expect(plan.gross).toBe(2900)
  })

  it('drops unpriced, zero, and vanished picks', () => {
    expect(planOutsideSells(holdings, { DEAD: 4, SBIN: 0, GONE: 10 }).orders).toEqual([])
  })

  it('holds back the cash buffer from what the planner can spend', () => {
    const plan = planOutsideSells(holdings, { SBIN: 10 }, 0.5)
    expect(plan.gross).toBe(8000)
    expect(plan.net).toBeCloseTo(7960)
  })
})
