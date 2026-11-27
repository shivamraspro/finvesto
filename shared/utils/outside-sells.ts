import type { IgnoredHolding } from '../types'

export interface OutsideSell {
  symbol: string
  qty: number
  price: number
  /** qty × price, before charges. */
  amount: number
}

export interface OutsideSellPlan {
  orders: OutsideSell[]
  /** Σ amount. */
  gross: number
  /** What the planner may count on: gross less the cash buffer, as for any other sell. */
  net: number
}

/**
 * Turns the user's picks among ignored holdings (symbol → quantity to sell) into sell
 * orders. Quantities are whole shares clamped to what is sellable now; picks for holdings
 * that no longer exist, or have no price, are dropped.
 */
export function planOutsideSells(
  holdings: IgnoredHolding[],
  picks: Record<string, number>,
  cashBufferPct = 0,
): OutsideSellPlan {
  const orders: OutsideSell[] = []
  for (const h of holdings) {
    const wanted = picks[h.symbol]
    if (wanted == null || !(h.price > 0)) continue
    const qty = Math.min(Math.max(0, Math.floor(wanted)), h.sellableQty)
    if (qty > 0) orders.push({ symbol: h.symbol, qty, price: h.price, amount: qty * h.price })
  }
  const gross = orders.reduce((s, o) => s + o.amount, 0)
  return { orders, gross, net: gross * (1 - Math.max(0, cashBufferPct) / 100) }
}
