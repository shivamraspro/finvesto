import { describe, expect, it } from 'vitest'
import { planRebalance, type RebalanceAsset, type RebalancePlan } from '../shared/utils/rebalance'

const asset = (symbol: string, target: number, price: number, qty: number, sellable = qty): RebalanceAsset =>
  ({ symbol, target, price, qty, sellable })

const line = (plan: RebalancePlan, symbol: string) => plan.lines.find(l => l.symbol === symbol)!

/** Net cash used by the plan, using the same buffer model as the planner. */
const netCash = (plan: RebalancePlan, bufferPct = 0) => {
  const b = bufferPct / 100
  return plan.buys * (1 + b) - plan.sells * (1 - b)
}

describe('planRebalance — exact cases', () => {
  it('reallocates with zero extra cash', () => {
    const plan = planRebalance([asset('A', 50, 100, 10), asset('B', 50, 50, 0)], { extraCash: 0, mode: 'full' })
    expect(line(plan, 'A')).toMatchObject({ delta: -5, side: 'SELL', amount: 500 })
    expect(line(plan, 'B')).toMatchObject({ delta: 10, side: 'BUY', amount: 500 })
    expect(plan.leftover).toBe(0)
    expect(plan.driftAfter).toBeCloseTo(0)
  })

  it('buy-only deploys extra cash into the underweight stock', () => {
    const plan = planRebalance([asset('A', 50, 100, 10), asset('B', 50, 50, 0)], { extraCash: 1000, mode: 'buy-only' })
    expect(line(plan, 'A').delta).toBe(0)
    expect(line(plan, 'B').delta).toBe(20)
    expect(plan.leftover).toBe(0)
  })

  it('makes no trades when already balanced and no cash is added', () => {
    const plan = planRebalance([asset('A', 60, 100, 6), asset('B', 40, 200, 2)], { extraCash: 0, mode: 'full' })
    expect(plan.tradeCount).toBe(0)
    expect(plan.driftBefore).toBeCloseTo(0)
  })

  it('normalises targets that do not sum to 100', () => {
    const plan = planRebalance([asset('A', 1, 10, 0), asset('B', 1, 10, 0)], { extraCash: 200, mode: 'full' })
    expect(line(plan, 'A').target).toBeCloseTo(50)
    expect(line(plan, 'A').newQty).toBe(10)
    expect(line(plan, 'B').newQty).toBe(10)
  })
})

describe('planRebalance — constraints', () => {
  it('buy-only never sells and never spends more than the extra cash', () => {
    const assets = [asset('A', 20, 1500, 100), asset('B', 30, 700, 20), asset('C', 50, 90, 50)]
    const plan = planRebalance(assets, { extraCash: 25_000, mode: 'buy-only' })
    expect(plan.lines.every(l => l.delta >= 0)).toBe(true)
    expect(plan.buys).toBeLessThanOrEqual(25_000)
    expect(plan.driftAfter).toBeLessThan(plan.driftBefore)
  })

  it('buy-only with zero extra cash makes no trades', () => {
    const plan = planRebalance([asset('A', 50, 100, 10), asset('B', 50, 50, 0)], { extraCash: 0, mode: 'buy-only' })
    expect(plan.tradeCount).toBe(0)
  })

  it('never sells more than the sellable quantity', () => {
    const plan = planRebalance([asset('A', 50, 100, 10, 2), asset('B', 50, 50, 0)], { extraCash: 0, mode: 'full' })
    expect(line(plan, 'A').delta).toBe(-2)
    expect(line(plan, 'B').delta).toBe(4)
  })

  it('skips a stock it cannot afford', () => {
    const plan = planRebalance([asset('CHEAP', 50, 10, 0), asset('PRICEY', 50, 5000, 0)], { extraCash: 1000, mode: 'full' })
    expect(line(plan, 'PRICEY').delta).toBe(0)
    expect(line(plan, 'CHEAP').newQty * 10).toBeLessThanOrEqual(1000)
    expect(plan.leftover).toBeGreaterThanOrEqual(0)
  })

  it('buys a stock that is not held yet', () => {
    const plan = planRebalance([asset('HELD', 50, 100, 100), asset('NEW', 50, 250, 0)], { extraCash: 10_000, mode: 'full' })
    expect(line(plan, 'NEW').side).toBe('BUY')
    expect(line(plan, 'NEW').newQty).toBe(40)
  })

  it('reserves the cash buffer on every trade', () => {
    const assets = [asset('A', 50, 100, 10), asset('B', 50, 50, 0)]
    const plan = planRebalance(assets, { extraCash: 0, mode: 'full', cashBufferPct: 1 })
    expect(netCash(plan, 1)).toBeLessThanOrEqual(1e-6)
    // With a 1% buffer, selling 5 A (₹495 net) cannot fund 10 B (₹505 gross+buffer).
    expect(line(plan, 'B').delta).toBe(9)
  })

  it('drops trades below the minimum trade value and stays cash-feasible', () => {
    const assets = [asset('A', 34, 100, 30), asset('B', 33, 100, 33), asset('C', 33, 100, 37)]
    const plan = planRebalance(assets, { extraCash: 0, mode: 'full', minTradeValue: 500 })
    for (const l of plan.lines) {
      if (l.side) expect(l.amount).toBeGreaterThanOrEqual(500)
    }
    expect(netCash(plan)).toBeLessThanOrEqual(1e-6)
  })

  it('rejects a missing price', () => {
    expect(() => planRebalance([asset('A', 100, 0, 1)], { extraCash: 0, mode: 'full' })).toThrow(/price/)
  })
})

describe('planRebalance — invariants on random portfolios', () => {
  // Deterministic PRNG so failures are reproducible.
  const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32)

  it.each(Array.from({ length: 200 }, (_, i) => i))('seed %i', (seed) => {
    const rand = rng(seed + 1)
    const n = 2 + Math.floor(rand() * 12)
    const assets = Array.from({ length: n }, (_, i) => {
      const qty = rand() < 0.2 ? 0 : Math.floor(rand() * 400)
      return asset(`S${i}`, 1 + Math.floor(rand() * 20), Math.round((5 + rand() * 4000) * 100) / 100, qty, Math.floor(qty * rand()))
    })
    const mode = rand() < 0.5 ? 'full' : 'buy-only'
    const bufferPct = rand() < 0.5 ? 0 : 0.5
    const extraCash = rand() < 0.3 ? 0 : Math.floor(rand() * 200_000)
    const minTradeValue = rand() < 0.5 ? 0 : 1000
    const plan = planRebalance(assets, { extraCash, mode, cashBufferPct: bufferPct, minTradeValue })

    // Cash feasibility: trades are funded by extra cash plus sale proceeds.
    expect(netCash(plan, bufferPct)).toBeLessThanOrEqual(extraCash + 1e-6)
    plan.lines.forEach((l, i) => {
      const a = assets[i]!
      expect(Number.isInteger(l.newQty)).toBe(true)
      expect(l.newQty).toBeGreaterThanOrEqual(mode === 'full' ? a.qty - a.sellable : a.qty)
      if (l.side) expect(l.amount).toBeGreaterThanOrEqual(minTradeValue)
    })
    // With no minimum trade size the plan's squared error must not exceed doing nothing.
    if (minTradeValue === 0 && bufferPct === 0) {
      const total = plan.valueBefore + extraCash
      const targetSum = assets.reduce((s, a) => s + a.target, 0)
      const err = (qtyOf: (i: number) => number) =>
        assets.reduce((s, a, i) => s + (qtyOf(i) * a.price - (a.target / targetSum) * total) ** 2, 0)
      expect(err(i => plan.lines[i]!.newQty)).toBeLessThanOrEqual(err(i => assets[i]!.qty) * (1 + 1e-9))
    }
  })
})

describe('planRebalance — bounds (edited full rebalance)', () => {
  const assets = [asset('A', 50, 100, 20), asset('B', 25, 50, 0), asset('C', 25, 25, 0)]
  const full = planRebalance(assets, { extraCash: 0, mode: 'full' })

  it('keeps a pinned stock exactly where it is set', () => {
    expect(line(full, 'A').delta).toBe(-10)
    const plan = planRebalance(assets, { extraCash: 0, mode: 'full', bounds: { A: { min: 16, max: 16 } } })
    expect(line(plan, 'A')).toMatchObject({ newQty: 16, delta: -4, side: 'SELL' })
    // Smaller sell → less to spend: the buys shrink, still cash-feasible.
    expect(plan.buys).toBeLessThan(full.buys)
    expect(netCash(plan)).toBeLessThanOrEqual(1e-6)
  })

  it('respects a minimum on unpinned stocks (no extra sells) and a maximum on buys', () => {
    const plan = planRebalance(assets, { extraCash: 0, mode: 'full', bounds: { A: { min: 15 }, B: { max: 4 } } })
    expect(line(plan, 'A').newQty).toBeGreaterThanOrEqual(15)
    expect(line(plan, 'B').newQty).toBeLessThanOrEqual(4)
    expect(netCash(plan)).toBeLessThanOrEqual(1e-6)
  })

  it('never lets a bound sell beyond the sellable quantity', () => {
    const plan = planRebalance([asset('A', 50, 100, 20, 5), asset('B', 50, 50, 0)], { extraCash: 0, mode: 'full', bounds: { A: { min: 0, max: 0 } } })
    expect(line(plan, 'A').newQty).toBe(15)
  })

  it('does not freeze a pinned trade below the minimum trade value', () => {
    const plan = planRebalance(assets, { extraCash: 0, mode: 'full', minTradeValue: 1000, bounds: { A: { min: 19, max: 19 } } })
    expect(line(plan, 'A').delta).toBe(-1)
  })

  it('reports infeasible pins instead of overspending', () => {
    expect(() => planRebalance(assets, { extraCash: 0, mode: 'full', bounds: { A: { min: 20, max: 20 }, B: { min: 10, max: 10 } } }))
      .toThrow(/infeasible/)
  })

  it('caps buy-only buys with a maximum', () => {
    const plan = planRebalance(assets, { extraCash: 1000, mode: 'buy-only', bounds: { B: { max: 2 } } })
    expect(line(plan, 'B').newQty).toBeLessThanOrEqual(2)
    expect(line(plan, 'A').delta).toBeGreaterThanOrEqual(0)
  })
})
