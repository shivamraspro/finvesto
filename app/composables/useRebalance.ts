import type { PortfolioItem, PortfolioResponse, RebalanceMode } from '#shared/types'
import type { RebalancePlan } from '#shared/utils/rebalance'
import type { OutsideSellPlan } from '#shared/utils/outside-sells'

export interface RebalanceSettings {
  extraCash: number
  mode: RebalanceMode
  minTradeValue: number
  cashBufferPct: number
}

const ADVANCED_KEY = 'finvesto:advanced'
const PRICES_KEY = (userId: string) => `finvesto:prices:${userId}`

interface StoredPrices {
  /** The Kite session these prices belong to (its login time). */
  session: string
  expiresAt: string
  prices: Record<string, number>
}

/**
 * Manual prices live for one Kite session: they are kept across reloads, and dropped
 * at the next login (Kite ends every session at 06:00 IST) or on logout.
 */
function loadPrices(): Record<string, number> {
  if (!import.meta.client) return {}
  const { user, session } = useUserSession()
  if (!user.value || !session.value?.loggedInAt) return {}
  const key = PRICES_KEY(user.value.userId)
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as StoredPrices | null
    if (saved && saved.session === session.value.loggedInAt && Date.parse(saved.expiresAt) > Date.now()) return saved.prices
    localStorage.removeItem(key)
  }
  catch {
    // ignore corrupt or unavailable storage
  }
  return {}
}

function savePrices(prices: Record<string, number>) {
  if (!import.meta.client) return
  const { user, session } = useUserSession()
  if (!user.value || !session.value?.loggedInAt) return
  try {
    const key = PRICES_KEY(user.value.userId)
    if (!Object.keys(prices).length) return localStorage.removeItem(key)
    const value: StoredPrices = { session: session.value.loggedInAt, expiresAt: session.value.expiresAt, prices }
    localStorage.setItem(key, JSON.stringify(value))
  }
  catch {
    // private mode: prices still work until the page is reloaded
  }
}

/** Forget this user's saved manual prices (on logout). */
export function clearSavedPrices(userId: string) {
  try {
    localStorage.removeItem(PRICES_KEY(userId))
  }
  catch {
    // nothing to clear
  }
}

/** Planner inputs shared across components. Advanced settings persist per browser. */
export function useRebalanceSettings() {
  const settings = useState<RebalanceSettings>('rebalance-settings', () => {
    const defaults: RebalanceSettings = { extraCash: 0, mode: 'full', minTradeValue: 0, cashBufferPct: 0.5 }
    if (import.meta.client) {
      try {
        const saved = JSON.parse(localStorage.getItem(ADVANCED_KEY) ?? '{}') as Partial<RebalanceSettings>
        if (typeof saved.minTradeValue === 'number') defaults.minTradeValue = saved.minTradeValue
        if (typeof saved.cashBufferPct === 'number') defaults.cashBufferPct = saved.cashBufferPct
      }
      catch {
        // ignore corrupt storage
      }
    }
    return defaults
  })
  /** Manual prices for stocks without a live price, keyed by symbol. */
  const priceOverrides = useState<Record<string, number>>('price-overrides', loadPrices)
  /** Holdings outside the portfolio picked for sale: symbol → quantity. */
  const outsidePicks = useState<Record<string, number>>('outside-picks', () => ({}))
  /** Full rebalance edits: quantities the user fixed after rebalancing, symbol → shares. */
  const customPins = useState<Record<string, number>>('custom-pins', () => ({}))

  function setPin(symbol: string, qty: number | null) {
    const { [symbol]: _, ...rest } = customPins.value
    customPins.value = qty == null ? rest : { ...rest, [symbol]: qty }
  }

  function setPriceOverride(symbol: string, price: number | null) {
    const { [symbol]: _, ...rest } = priceOverrides.value
    priceOverrides.value = price && price > 0 ? { ...rest, [symbol]: price } : rest
    savePrices(priceOverrides.value)
  }

  function persistAdvanced() {
    if (!import.meta.client) return
    const { minTradeValue, cashBufferPct } = settings.value
    localStorage.setItem(ADVANCED_KEY, JSON.stringify({ minTradeValue, cashBufferPct }))
  }

  return { settings, priceOverrides, setPriceOverride, outsidePicks, customPins, setPin, persistAdvanced }
}

/** The price to plan with: Kite's live price wins; a manual price only fills a gap. */
export function planningPrice(item: PortfolioItem, overrides: Record<string, number>): number | null {
  if (item.priceSource === 'live' && item.price) return item.price
  return overrides[item.symbol] ?? item.price
}

/** Full rebalance edits: the quantities a stock's handle can be dragged between. */
export interface PinRange { min: number, max: number }

export interface PlanResult {
  plan: RebalancePlan | null
  /** Full rebalance only: the unedited plan the user's edits start from. */
  basePlan: RebalancePlan | null
  /** Full rebalance only: the user's fixed quantities, clamped to what is possible now. */
  pins: Record<string, number>
  /** Full rebalance only: draggable range per symbol (omitted when nothing can change). */
  ranges: Record<string, PinRange>
  /** Sells of holdings outside the portfolio, whose proceeds fund the plan. */
  outside: OutsideSellPlan
  /** Symbols that need a price before a plan can be made. */
  missingPrices: string[]
  error: string | null
}

const NO_OUTSIDE: OutsideSellPlan = { orders: [], gross: 0, net: 0 }
const EMPTY = { basePlan: null, pins: {}, ranges: {} }

/** Live rebalance plan for the loaded portfolio and current settings. */
export function useRebalancePlan(portfolio: Ref<PortfolioResponse | null | undefined>) {
  const { settings, priceOverrides, outsidePicks, customPins } = useRebalanceSettings()

  const result = computed<PlanResult>(() => {
    const p = portfolio.value
    if (!p || p.items.length === 0) return { plan: null, outside: NO_OUTSIDE, missingPrices: [], error: null, ...EMPTY }

    const priced = p.items.map(i => ({ item: i, price: planningPrice(i, priceOverrides.value) }))
    const missingPrices = priced.filter(x => !(x.price && x.price > 0)).map(x => x.item.symbol)
    const outside = planOutsideSells(p.ignored.holdings, outsidePicks.value, settings.value.cashBufferPct || 0)
    if (missingPrices.length) return { plan: null, outside, missingPrices, error: null, ...EMPTY }

    const assets = priced.map(({ item, price }) => ({ symbol: item.symbol, target: item.target, price: price!, qty: item.qty, sellable: item.sellableQty }))
    const mode = settings.value.mode
    const opts = {
      // Money from selling outside holdings is spent like money added.
      extraCash: (settings.value.extraCash || 0) + outside.net,
      minTradeValue: settings.value.minTradeValue || 0,
      cashBufferPct: settings.value.cashBufferPct || 0,
    }

    let base: RebalancePlan
    try {
      base = planRebalance(assets, { ...opts, mode })
    }
    catch (e) {
      return { plan: null, outside, missingPrices: [], error: (e as Error).message, ...EMPTY }
    }
    if (mode !== 'full') return { plan: base, outside, missingPrices: [], error: null, ...EMPTY }

    // Edits: a stock's handle runs from selling every sellable share to the unedited plan's buy.
    // Untouched stocks re-plan around the edits but never sell more than the unedited plan did,
    // so a smaller sell shrinks the buys instead of forcing sells elsewhere.
    const ranges: Record<string, PinRange> = {}
    const pins: Record<string, number> = {}
    const bounds: Record<string, { min?: number, max?: number }> = {}
    for (const [i, a] of assets.entries()) {
      const fullQty = base.lines[i]!.newQty
      const range = { min: a.qty - a.sellable, max: Math.max(a.qty, fullQty) }
      if (range.max > range.min) ranges[a.symbol] = range
      const pin = customPins.value[a.symbol]
      if (pin != null && range.max > range.min) {
        pins[a.symbol] = Math.min(range.max, Math.max(range.min, Math.round(pin)))
        bounds[a.symbol] = { min: pins[a.symbol], max: pins[a.symbol] }
      }
      else {
        bounds[a.symbol] = { min: Math.min(a.qty, fullQty) }
      }
    }
    if (!Object.keys(pins).length) return { plan: base, basePlan: base, pins, ranges, outside, missingPrices: [], error: null }
    try {
      const plan = planRebalance(assets, { ...opts, mode: 'full', bounds })
      return { plan, basePlan: base, pins, ranges, outside, missingPrices: [], error: null }
    }
    catch (e) {
      const msg = (e as Error).message
      return {
        plan: null, basePlan: base, pins, ranges, outside, missingPrices: [],
        error: /infeasible/.test(msg) ? 'Not enough cash for the quantities you set. Sell more or buy less, or add money.' : msg,
      }
    }
  })

  return { result, settings, priceOverrides }
}
