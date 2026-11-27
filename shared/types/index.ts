export type Exchange = 'NSE' | 'BSE'
export type Side = 'BUY' | 'SELL'
export type Phase = 'sell' | 'buy'
export type RebalanceMode = 'full' | 'buy-only'

/** Where an item's price came from. Only `live` reflects the current market. */
export type PriceSource = 'live' | 'prev_close' | 'none'

export interface MarketStatus {
  open: boolean
  /** Human label, e.g. "Open till 15:30" or "Closed · opens Mon 09:15". */
  label: string
}

export interface PortfolioItem {
  name: string
  symbol: string
  exchange: Exchange
  isin: string | null
  /** Target allocation in percent (0–100). */
  target: number
  /** Total held quantity (settled + T1). */
  qty: number
  /** Quantity that can be sold now. */
  sellableQty: number
  price: number | null
  priceSource: PriceSource
  tickSize: number
  /** qty × price (0 when unpriced). */
  value: number
  /** Share of the matched portfolio value, in percent. */
  currentPct: number
  /** currentPct − target, in percentage points. */
  driftPct: number
  avgPrice: number | null
  pnl: number | null
  dayChangePct: number | null
}

/** A holding outside the configured portfolio. Ignored by the planner unless picked to sell. */
export interface IgnoredHolding {
  symbol: string
  exchange: Exchange
  qty: number
  /** Quantity that can be sold now. */
  sellableQty: number
  /** Kite's last price for the holding. */
  price: number
  value: number
}

/** One Kite holding as shown on the holdings page (every holding, in the plan or not). */
export interface HoldingView {
  symbol: string
  exchange: Exchange
  /** Name from portfolio.yaml when the holding is in the plan. */
  name: string | null
  inPortfolio: boolean
  /** Settled + T1. */
  qty: number
  t1Qty: number
  avgPrice: number
  /** Kite's last traded price. */
  ltp: number
  /** Previous day's close, for the day's change. */
  closePrice: number | null
}

export interface PortfolioResponse {
  portfolioName: string
  items: PortfolioItem[]
  ignored: { count: number, value: number, holdings: IgnoredHolding[] }
  /** Every holding with quantity, for the holdings page. */
  holdings: HoldingView[]
  /** Value of holdings that match the configured portfolio. */
  totalValue: number
  /** Equity margin available in Kite (`margins.equity.net`), null if unavailable. */
  availableCash: number | null
  fetchedAt: string
  market: MarketStatus
  /** Whether baskets may be sent now (market open, or the testing override is on). */
  tradingAllowed: boolean
}

/** An order as tracked through Kite's order book for a finvesto run. */
export interface RunOrder {
  orderId: string
  symbol: string
  exchange: string
  side: Side
  phase: Phase
  qty: number
  filledQty: number
  avgPrice: number
  status: string
  statusMessage: string | null
  placedAt: string | null
}

export interface OrderRequest {
  symbol: string
  side: Side
  qty: number
}

export interface BasketHandoff {
  /** Form action URL (Kite's offsite basket endpoint). */
  action: string
  apiKey: string
  /** JSON-encoded basket array, posted as the `data` form field. */
  data: string
}
