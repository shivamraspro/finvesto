import type { H3Event } from 'h3'
import type { KiteConnect } from 'kiteconnect'
import type { Exchange, HoldingView, IgnoredHolding, PortfolioItem } from '../../shared/types'
import type { InstrumentInfo } from './instruments'
import type { UserPortfolio } from './portfolio-config'

type Kite = InstanceType<typeof KiteConnect>

/** The subset of Kite's holdings row we use (the SDK type lacks `t1_quantity`). */
export interface HoldingRow {
  tradingsymbol: string
  exchange: string
  isin: string
  quantity: number
  t1_quantity?: number
  used_quantity?: number
  last_price: number
  /** Previous day's close. */
  close_price?: number
  average_price: number
  pnl: number
  day_change_percentage: number
}

export type InstrumentLookup = (exchange: Exchange, symbol: string) => InstrumentInfo | undefined

export interface BuiltPortfolio {
  items: PortfolioItem[]
  ignored: { count: number, value: number, holdings: IgnoredHolding[] }
  holdings: HoldingView[]
  totalValue: number
}

/** Held = settled + T1. TODO(verify on live data): whether `quantity` drops intraday after a sell. */
const heldQty = (h: HoldingRow) => (h.quantity || 0) + (h.t1_quantity || 0)

/**
 * Joins Kite holdings with the configured target portfolio. Holdings match a
 * config entry by ISIN when the entry has one, otherwise by tradingsymbol.
 * Everything unmatched is reported as ignored and excluded from the math.
 */
export function buildPortfolio(portfolio: UserPortfolio, holdings: HoldingRow[], lookup: InstrumentLookup): BuiltPortfolio {
  const byIsin = new Map(holdings.map(h => [h.isin?.toUpperCase(), h]))
  const bySymbol = new Map(holdings.map(h => [h.tradingsymbol.toUpperCase(), h]))
  const matched = new Set<HoldingRow>()

  const draft = portfolio.holdings.map((cfg) => {
    const holding = (cfg.isin && byIsin.get(cfg.isin)) || bySymbol.get(cfg.symbol)
    if (holding) matched.add(holding)
    const info = lookup(cfg.exchange, cfg.symbol)
    const qty = holding ? heldQty(holding) : 0
    const sellableQty = holding ? Math.max(0, qty - (holding.used_quantity || 0)) : 0

    let price: number | null = null
    let priceSource: PortfolioItem['priceSource'] = 'none'
    if (holding && holding.last_price > 0) {
      price = holding.last_price
      priceSource = 'live'
    }
    else if (info && info.lastPrice > 0) {
      price = info.lastPrice
      priceSource = 'prev_close'
    }

    return {
      name: cfg.name,
      symbol: cfg.symbol,
      exchange: cfg.exchange,
      isin: cfg.isin ?? holding?.isin ?? null,
      target: cfg.target,
      qty,
      sellableQty,
      price,
      priceSource,
      tickSize: info?.tickSize ?? 0.05,
      value: price ? qty * price : 0,
      avgPrice: holding && qty > 0 ? holding.average_price : null,
      pnl: holding && qty > 0 ? holding.pnl : null,
      dayChangePct: holding && qty > 0 ? holding.day_change_percentage : null,
    }
  })

  const totalValue = draft.reduce((s, i) => s + i.value, 0)
  const items: PortfolioItem[] = draft.map((i) => {
    const currentPct = totalValue > 0 ? (i.value / totalValue) * 100 : 0
    return { ...i, currentPct, driftPct: currentPct - i.target }
  })

  const ignoredHoldings: IgnoredHolding[] = holdings
    .filter(h => !matched.has(h) && heldQty(h) > 0)
    .map((h) => {
      const qty = heldQty(h)
      const price = h.last_price || 0
      return {
        symbol: h.tradingsymbol,
        exchange: (h.exchange === 'BSE' ? 'BSE' : 'NSE') as Exchange,
        qty,
        sellableQty: Math.max(0, qty - (h.used_quantity || 0)),
        price,
        value: qty * price,
      }
    })
    .sort((a, b) => b.value - a.value)

  const nameOf = new Map<HoldingRow, string>()
  for (const cfg of portfolio.holdings) {
    const h = (cfg.isin && byIsin.get(cfg.isin)) || bySymbol.get(cfg.symbol)
    if (h) nameOf.set(h, cfg.name)
  }
  const views: HoldingView[] = holdings
    .filter(h => heldQty(h) > 0)
    .map((h) => {
      // Fall back to the day's % change when Kite omits the previous close.
      const close = h.close_price && h.close_price > 0
        ? h.close_price
        : h.last_price > 0 && Number.isFinite(h.day_change_percentage) ? h.last_price / (1 + h.day_change_percentage / 100) : null
      return {
        symbol: h.tradingsymbol,
        exchange: (h.exchange === 'BSE' ? 'BSE' : 'NSE') as Exchange,
        name: nameOf.get(h) ?? null,
        inPortfolio: matched.has(h),
        qty: heldQty(h),
        t1Qty: h.t1_quantity || 0,
        avgPrice: h.average_price || 0,
        ltp: h.last_price || 0,
        closePrice: close,
      }
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol))

  return {
    items,
    holdings: views,
    totalValue,
    ignored: {
      count: ignoredHoldings.length,
      value: ignoredHoldings.reduce((s, h) => s + h.value, 0),
      holdings: ignoredHoldings,
    },
  }
}

/** The user's configured portfolio; a user missing from the config is logged out. */
export async function requirePortfolio(event: H3Event, userId: string): Promise<UserPortfolio> {
  const portfolio = await getUserPortfolio(userId)
  if (!portfolio) {
    await clearUserSession(event)
    throw createError({ statusCode: 403, message: `${userId} has no portfolio in the finvesto config.`, data: { code: 'not_allowed' } })
  }
  return portfolio
}

/**
 * Fetches holdings (and margins) from Kite and joins them with the config.
 * The daily instrument dump is only fetched when a stock has no live price.
 */
export async function loadLivePortfolio(event: H3Event) {
  const { kite, user } = await useKite(event)
  const portfolio = await requirePortfolio(event, user.userId)

  const [holdings, margins] = await Promise.all([
    kiteCall(event, () => kite.getHoldings() as Promise<unknown> as Promise<HoldingRow[]>),
    // All segments: GET /user/margins returns { equity, commodity }. (The
    // per-segment route returns the segment object itself, unlike the SDK type.)
    kiteCall(event, () => kite.getMargins()).catch((e) => {
      if (isError(e) && e.statusCode === 401) throw e
      return null
    }),
  ])

  let built = buildPortfolio(portfolio, holdings, () => undefined)
  if (built.items.some(i => i.priceSource === 'none')) {
    const lookup = await instrumentLookup(kite, portfolio)
    built = buildPortfolio(portfolio, holdings, lookup)
  }

  return { user, portfolio, built, holdings, availableCash: margins?.equity?.net ?? null }
}

async function instrumentLookup(kite: Kite, portfolio: UserPortfolio): Promise<InstrumentLookup> {
  const exchanges = [...new Set(portfolio.holdings.map(h => h.exchange))]
  const maps = new Map(await Promise.all(exchanges.map(async ex => [ex, await getInstruments(kite, ex)] as const)))
  return (exchange, symbol) => maps.get(exchange)?.get(symbol)
}
