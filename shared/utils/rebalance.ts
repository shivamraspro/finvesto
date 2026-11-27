import type { RebalanceMode, Side } from '../types'

export interface RebalanceAsset {
  symbol: string
  /** Target weight in percent; normalised by the sum of all targets. */
  target: number
  /** Price used for planning (must be > 0). */
  price: number
  /** Units held now. */
  qty: number
  /** Units that may be sold now (0 ≤ sellable ≤ qty). */
  sellable: number
}

export interface RebalanceOptions {
  /** Fresh money added to the portfolio (₹, ≥ 0). */
  extraCash: number
  /** `full` buys and sells; `buy-only` only deploys extraCash. */
  mode: RebalanceMode
  /**
   * Optional limits on each stock's quantity after rebalancing, by symbol.
   * `min === max` fixes the stock at that quantity. Limits never let a sell
   * exceed the sellable quantity, or a buy-only plan sell.
   */
  bounds?: Record<string, { min?: number, max?: number }>
  /** Trades worth less than this (₹) are skipped. */
  minTradeValue?: number
  /**
   * Allowance for charges and slippage, in percent: a buy is budgeted at
   * price × (1 + b) and a sell is assumed to yield price × (1 − b).
   */
  cashBufferPct?: number
}

export interface RebalanceLine {
  symbol: string
  /** Normalised target, percent. */
  target: number
  price: number
  qty: number
  newQty: number
  /** newQty − qty: positive = buy, negative = sell. */
  delta: number
  side: Side | null
  /** |delta| × price (gross, before charges). */
  amount: number
  beforePct: number
  afterPct: number
}

export interface RebalancePlan {
  lines: RebalanceLine[]
  /** Gross value of sells / buys (₹). */
  sells: number
  buys: number
  extraCash: number
  /** Cash left over after all trades, net of the buffer allowance. */
  leftover: number
  valueBefore: number
  valueAfter: number
  /** Max |current% − target%| before and after, in percentage points. */
  driftBefore: number
  driftAfter: number
  tradeCount: number
}

const EPS = 1e-6
const MAX_STEPS = 1_000_000

/**
 * Integer-unit rebalance that minimises Σ (valueᵢ − targetValueᵢ)², subject to
 * cash never going negative and sells never exceeding sellable units.
 *
 * 1. Start near the continuous optimum (floor of target units for `full`,
 *    water-filling of the extra cash for `buy-only`).
 * 2. Repair: while cash < 0, remove the unit whose removal hurts least.
 * 3. Greedy: while affordable, add the unit that reduces the error most.
 * 4. Freeze trades below `minTradeValue` at the current holding and repeat.
 *
 * Optional `bounds` limit each stock's final quantity (see RebalanceOptions).
 */
export function planRebalance(assets: RebalanceAsset[], opts: RebalanceOptions): RebalancePlan {
  validate(assets)
  const b = Math.max(0, opts.cashBufferPct ?? 0) / 100
  const minTrade = Math.max(0, opts.minTradeValue ?? 0)
  const extraCash = Math.max(0, opts.extraCash || 0)
  const n = assets.length

  const p = assets.map(a => a.price)
  const q = assets.map(a => a.qty)
  const targetSum = assets.reduce((s, a) => s + a.target, 0)
  const valueBefore = sum(assets.map(a => a.qty * a.price))
  const total = valueBefore + extraCash
  const T = assets.map(a => (a.target / targetSum) * total)
  const sells = opts.mode !== 'buy-only'
  const lo = assets.map((a) => {
    const floor = sells ? a.qty - a.sellable : a.qty
    return Math.max(floor, Math.ceil(opts.bounds?.[a.symbol]?.min ?? floor))
  })
  const hi = assets.map((a, i) => Math.max(lo[i]!, Math.floor(opts.bounds?.[a.symbol]?.max ?? Infinity)))
  /** Fixed by the caller: never moved, never frozen. */
  const pinned = assets.map((_, i) => lo[i] === hi[i])
  const clamp = (v: number, i: number) => Math.min(hi[i]!, Math.max(lo[i]!, v))
  const frozen = new Array<boolean>(n).fill(false)

  const x = (sells
    ? assets.map((a, i) => Math.floor(T[i]! / a.price))
    : waterFillStart(assets, T, extraCash / (1 + b))
  ).map(clamp)

  const buyCost = (i: number) => p[i]! * (1 + b)
  const sellYield = (i: number) => p[i]! * (1 - b)
  /** Cash consumed by adding one unit at i. */
  const addCost = (i: number) => (x[i]! < q[i]! ? sellYield(i) : buyCost(i))
  /** Cash freed by removing one unit at i. */
  const removeGain = (i: number) => (x[i]! > q[i]! ? buyCost(i) : sellYield(i))
  const cash = () => {
    let c = extraCash
    for (let i = 0; i < n; i++) {
      const d = x[i]! - q[i]!
      c += d < 0 ? -d * sellYield(i) : -d * buyCost(i)
    }
    return c
  }
  const canAdd = (i: number) => (sells || x[i]! >= q[i]!) && x[i]! + 1 <= hi[i]!
  const canRemove = (i: number) => x[i]! - 1 >= lo[i]!

  let steps = 0
  for (let round = 0; round <= n; round++) {
    // Repair: restore cash ≥ 0 by removing the least harmful unit.
    let c = cash()
    while (c < -EPS) {
      let best = -1
      let bestPenalty = Infinity
      for (let i = 0; i < n; i++) {
        if (frozen[i] || !canRemove(i)) continue
        const penalty = p[i]! * (p[i]! + 2 * (T[i]! - x[i]! * p[i]!))
        if (penalty < bestPenalty) { bestPenalty = penalty; best = i }
      }
      if (best < 0) throw new Error('Rebalance infeasible: cannot free enough cash')
      c += removeGain(best)
      x[best]!--
      if (++steps > MAX_STEPS) throw new Error('Rebalance did not converge')
    }

    // Greedy: add the unit with the largest error reduction that cash allows.
    for (;;) {
      let best = -1
      let bestGain = EPS
      for (let i = 0; i < n; i++) {
        if (frozen[i] || !canAdd(i) || addCost(i) > c + EPS) continue
        const gain = p[i]! * (2 * (T[i]! - x[i]! * p[i]!) - p[i]!)
        if (gain > bestGain) { bestGain = gain; best = i }
      }
      if (best < 0) break
      c -= addCost(best)
      x[best]!++
      if (++steps > MAX_STEPS) throw new Error('Rebalance did not converge')
    }

    // Freeze trades too small to be worth placing, then re-solve.
    let changed = false
    for (let i = 0; i < n; i++) {
      if (frozen[i] || pinned[i] || x[i] === q[i] || q[i]! < lo[i]! || q[i]! > hi[i]!) continue
      if (Math.abs(x[i]! - q[i]!) * p[i]! < minTrade) {
        x[i] = q[i]!
        frozen[i] = true
        changed = true
      }
    }
    if (!changed) break
  }

  const valueAfter = sum(x.map((xi, i) => xi * p[i]!))
  const lines: RebalanceLine[] = assets.map((a, i) => {
    const delta = x[i]! - a.qty
    return {
      symbol: a.symbol,
      target: (a.target / targetSum) * 100,
      price: a.price,
      qty: a.qty,
      newQty: x[i]!,
      delta,
      side: delta > 0 ? 'BUY' : delta < 0 ? 'SELL' : null,
      amount: Math.abs(delta) * a.price,
      beforePct: valueBefore > 0 ? ((a.qty * a.price) / valueBefore) * 100 : 0,
      afterPct: valueAfter > 0 ? ((x[i]! * a.price) / valueAfter) * 100 : 0,
    }
  })

  return {
    lines,
    sells: sum(lines.filter(l => l.side === 'SELL').map(l => l.amount)),
    buys: sum(lines.filter(l => l.side === 'BUY').map(l => l.amount)),
    extraCash,
    leftover: Math.max(0, cash()),
    valueBefore,
    valueAfter,
    driftBefore: maxDrift(lines, 'beforePct'),
    driftAfter: maxDrift(lines, 'afterPct'),
    tradeCount: lines.filter(l => l.side).length,
  }
}

/**
 * Buy-only starting point: spend `budget` so that each stock's value rises
 * towards its target by y = max(0, deficit − λ), with λ chosen so Σy = budget
 * (the least-squares optimum without integer constraints), then floor to units.
 */
function waterFillStart(assets: RebalanceAsset[], T: number[], budget: number): number[] {
  const deficits = assets.map((a, i) => T[i]! - a.qty * a.price)
  if (budget <= 0) return assets.map(a => a.qty)
  const positive = deficits.filter(d => d > 0).sort((a, b) => b - a)
  let lambda = 0
  let running = 0
  for (let k = 0; k < positive.length; k++) {
    running += positive[k]!
    const candidate = (running - budget) / (k + 1)
    const next = positive[k + 1] ?? 0
    if (candidate >= next) { lambda = Math.max(0, candidate); break }
  }
  return assets.map((a, i) => a.qty + Math.floor(Math.max(0, deficits[i]! - lambda) / a.price))
}

function validate(assets: RebalanceAsset[]) {
  if (assets.length === 0) throw new Error('Nothing to rebalance')
  for (const a of assets) {
    if (!(a.price > 0) || !Number.isFinite(a.price)) throw new Error(`Missing or invalid price for ${a.symbol}`)
    if (!Number.isInteger(a.qty) || a.qty < 0) throw new Error(`Invalid quantity for ${a.symbol}`)
    if (!Number.isInteger(a.sellable) || a.sellable < 0 || a.sellable > a.qty) throw new Error(`Invalid sellable quantity for ${a.symbol}`)
    if (!(a.target >= 0)) throw new Error(`Invalid target for ${a.symbol}`)
  }
  if (!(assets.reduce((s, a) => s + a.target, 0) > 0)) throw new Error('Targets must add up to more than 0')
}

function maxDrift(lines: RebalanceLine[], key: 'beforePct' | 'afterPct') {
  return lines.reduce((m, l) => Math.max(m, Math.abs(l[key] - l.target)), 0)
}

function sum(values: number[]) {
  return values.reduce((s, v) => s + v, 0)
}
