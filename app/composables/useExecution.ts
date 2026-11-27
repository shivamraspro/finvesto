import type { BasketHandoff, Phase, PortfolioResponse, RebalanceMode, RunOrder, Side } from '#shared/types'
import type { RebalancePlan } from '#shared/utils/rebalance'
import type { OutsideSellPlan } from '#shared/utils/outside-sells'
import type { RebalanceSettings } from './useRebalance'

export interface PlannedOrder {
  symbol: string
  side: Side
  qty: number
  estPrice: number
  /** A holding outside the portfolio, sold to raise funds. */
  outside?: boolean
}

export interface BuyBudget {
  extraCash: number
  proceeds: number
  cashInKite: number | null
  budget: number
}

/**
 * A rebalance run. Kept in localStorage so it survives the round trip to
 * Kite's basket page; order status always comes from Kite's order book.
 */
export interface StoredRun {
  v: 1
  runId: string
  userId: string
  createdAt: string
  mode: RebalanceMode
  extraCash: number
  cashBufferPct: number
  minTradeValue: number
  /** Holdings and planning prices when the run started. */
  baseline: { symbol: string, target: number, qty: number, price: number }[]
  sells: PlannedOrder[]
  /** Computed after the sell step settles (from actual proceeds). */
  buys: PlannedOrder[] | null
  budget: BuyBudget | null
  stage: 'sell' | 'buy' | 'done'
  /** Edited full rebalance: shares the user fixed per symbol; the buy step never buys past them. */
  pins?: Record<string, number>
  /** Started on another device: only Kite's order book is known. */
  foreign?: boolean
}

export interface OrderRow {
  planned: PlannedOrder
  /** Latest Kite order for this symbol in this phase, if any. */
  order: RunOrder | null
}

export interface RunNotice {
  color: 'success' | 'warning' | 'error' | 'info'
  title: string
  description?: string
}

const TERMINAL = new Set(['COMPLETE', 'REJECTED', 'CANCELLED'])
const FAILED = new Set(['REJECTED', 'CANCELLED'])
export const BASKET_LIMIT = 10
const POLL_MS = 2000

let pollTimer: ReturnType<typeof setInterval> | null = null

export function useExecution() {
  const { $api } = useNuxtApp()
  const { user } = useUserSession()

  const run = useState<StoredRun | null>('run', () => null)
  const orders = useState<RunOrder[]>('run-orders', () => [])
  const open = useState('run-open', () => false)
  const busy = useState('run-busy', () => false)
  const notice = useState<RunNotice | null>('run-notice', () => null)

  const storageKey = () => (user.value ? `finvesto:run:${user.value.userId}` : null)

  function save() {
    const key = storageKey()
    if (!key || !import.meta.client) return
    if (run.value && !run.value.foreign) localStorage.setItem(key, JSON.stringify(run.value))
    else localStorage.removeItem(key)
  }

  function loadStored(): StoredRun | null {
    const key = storageKey()
    if (!key || !import.meta.client) return null
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? 'null') as StoredRun | null
      return value?.v === 1 ? value : null
    }
    catch {
      return null
    }
  }

  // ── Derived state ────────────────────────────────────────────────────────
  const phaseOrders = (phase: Phase) => orders.value.filter(o => o.phase === phase)

  function rowsFor(phase: Phase): OrderRow[] {
    const r = run.value
    if (!r) return []
    const placed = phaseOrders(phase)
    const planned: PlannedOrder[] = r.foreign
      ? placed.map(o => ({ symbol: o.symbol, side: o.side, qty: o.qty, estPrice: o.avgPrice }))
      : (phase === 'sell' ? r.sells : r.buys ?? [])
    return planned.map((p) => {
      const mine = placed.filter(o => o.symbol === p.symbol)
      const live = mine.filter(o => !FAILED.has(o.status))
      return { planned: p, order: (live.at(-1) ?? mine.at(-1)) ?? null }
    })
  }

  /** Planned orders not yet sent (or whose last attempt failed). */
  function remaining(phase: Phase): PlannedOrder[] {
    return rowsFor(phase).filter(r => !r.order || FAILED.has(r.order.status)).map(r => r.planned)
  }

  const hasPending = (phase: Phase) => phaseOrders(phase).some(o => !TERMINAL.has(o.status))

  const proceeds = computed(() => phaseOrders('sell').reduce((s, o) => s + o.filledQty * o.avgPrice, 0))

  const filledSells = (symbol: string) =>
    phaseOrders('sell').filter(o => o.symbol === symbol).reduce((s, o) => s + o.filledQty, 0)

  // ── Kite order book polling ──────────────────────────────────────────────
  async function refreshOrders() {
    if (!run.value) return
    try {
      orders.value = await $api<RunOrder[]>('/api/orders', { query: { runId: run.value.runId } })
    }
    catch (e) {
      notice.value = { color: 'error', title: 'Could not load order status', description: errorMessage(e) }
    }
    maybeFinish()
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer)
    pollTimer = null
  }

  function startPolling() {
    stopPolling()
    pollTimer = setInterval(async () => {
      await refreshOrders()
      const stage = run.value?.stage
      if (!run.value || stage === 'done' || !hasPending(stage === 'buy' ? 'buy' : 'sell')) stopPolling()
    }, POLL_MS)
  }

  function maybeFinish() {
    const r = run.value
    if (!r || r.stage !== 'buy' || !r.buys) return
    if (r.buys.length > 0 && remaining('buy').length === 0 && !hasPending('buy')) {
      r.stage = 'done'
      save()
    }
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  function start(portfolio: PortfolioResponse, plan: RebalancePlan, outside: OutsideSellPlan, settings: RebalanceSettings, overrides: Record<string, number>, pins: Record<string, number> = {}) {
    if (!user.value) return
    const toOrder = (side: Side) => plan.lines
      .filter(l => l.side === side)
      .map(l => ({ symbol: l.symbol, side, qty: Math.abs(l.delta), estPrice: l.price }))
    // Outside holdings picked for sale go in the same sell step; buys are then sized from what all sells raised.
    const sells: PlannedOrder[] = [
      ...toOrder('SELL'),
      ...outside.orders.map(o => ({ symbol: o.symbol, side: 'SELL' as const, qty: o.qty, estPrice: o.price, outside: true })),
    ]
    const buys = toOrder('BUY')

    run.value = {
      v: 1,
      runId: newRunId(),
      userId: user.value.userId,
      createdAt: new Date().toISOString(),
      mode: settings.mode,
      extraCash: settings.extraCash || 0,
      cashBufferPct: settings.cashBufferPct || 0,
      minTradeValue: settings.minTradeValue || 0,
      baseline: portfolio.items.map(i => ({ symbol: i.symbol, target: i.target, qty: i.qty, price: planningPrice(i, overrides) ?? 0 })),
      sells,
      // With nothing to sell, the plan's buys are already sized from fresh data.
      buys: sells.length ? null : buys,
      budget: sells.length ? null : { extraCash: settings.extraCash || 0, proceeds: 0, cashInKite: portfolio.availableCash, budget: settings.extraCash || 0 },
      stage: sells.length ? 'sell' : 'buy',
      ...(settings.mode === 'full' && Object.keys(pins).length ? { pins: { ...pins } } : {}),
    }
    orders.value = []
    notice.value = null
    save()
    open.value = true
  }

  /** Validates the next ≤10 remaining orders server-side, then hands them to Kite. */
  async function sendBasket(phase: Phase) {
    const r = run.value
    if (!r) return
    const chunk = remaining(phase).slice(0, BASKET_LIMIT)
    if (!chunk.length) return
    busy.value = true
    try {
      const handoff = await $api<BasketHandoff>('/api/basket', {
        method: 'POST',
        body: { runId: r.runId, phase, orders: chunk.map(o => ({ symbol: o.symbol, side: o.side, qty: o.qty })) },
      })
      submitBasketForm(handoff)
    }
    catch (e) {
      busy.value = false
      notice.value = { color: 'error', title: 'Could not send the basket', description: errorMessage(e) }
    }
  }

  /** Recalculates buys from what the sells actually raised and current cash in Kite. */
  async function computeBuys() {
    const r = run.value
    if (!r) return
    busy.value = true
    try {
      await refreshOrders()
      const fresh = await $api<PortfolioResponse>('/api/portfolio')
      const freshBySymbol = new Map(fresh.items.map(i => [i.symbol, i]))
      const assets = r.baseline.map((b) => {
        const f = freshBySymbol.get(b.symbol)
        const price = f?.priceSource === 'live' && f.price ? f.price : b.price
        return { symbol: b.symbol, target: b.target, price, qty: Math.max(0, b.qty - filledSells(b.symbol)), sellable: 0 }
      })
      const raised = proceeds.value
      const wanted = r.extraCash + raised
      const budget = fresh.availableCash != null ? Math.max(0, Math.min(wanted, fresh.availableCash)) : wanted
      // Edited stocks are bought up to the user's number at most (less if the sells raised less).
      const bounds = Object.fromEntries(r.baseline
        .filter(b => r.pins?.[b.symbol] != null)
        .map(b => [b.symbol, { max: Math.max(0, b.qty - filledSells(b.symbol)) + Math.max(0, r.pins![b.symbol]! - b.qty) }]))
      const plan = planRebalance(assets, { mode: 'buy-only', extraCash: budget, cashBufferPct: r.cashBufferPct, minTradeValue: r.minTradeValue, bounds })

      r.buys = plan.lines.filter(l => l.side === 'BUY').map(l => ({ symbol: l.symbol, side: 'BUY' as const, qty: l.delta, estPrice: l.price }))
      r.budget = { extraCash: r.extraCash, proceeds: raised, cashInKite: fresh.availableCash, budget }
      r.stage = 'buy'
      save()
    }
    catch (e) {
      notice.value = { color: 'error', title: 'Could not calculate buys', description: errorMessage(e) }
    }
    finally {
      busy.value = false
    }
  }

  function finish() {
    if (!run.value) return
    run.value.stage = 'done'
    save()
  }

  function discard() {
    stopPolling()
    run.value = null
    orders.value = []
    notice.value = null
    save()
    open.value = false
  }

  /** On page load: restore a stored run and interpret the return from Kite. */
  async function resume(query: Record<string, unknown>) {
    const qRun = isRunId(query.run) ? query.run : null
    const stored = loadStored()

    if (stored && (!qRun || stored.runId === qRun)) {
      run.value = stored
    }
    else if (qRun && user.value) {
      run.value = {
        v: 1, runId: qRun, userId: user.value.userId, createdAt: new Date().toISOString(),
        mode: 'full', extraCash: 0, cashBufferPct: 0, minTradeValue: 0,
        baseline: [], sells: [], buys: [], budget: null, stage: 'done', foreign: true,
      }
    }

    if (qRun) {
      open.value = true
      if (typeof query.mismatch === 'string') {
        notice.value = {
          color: 'error',
          title: `Kite used account ${query.mismatch}, not ${user.value?.userId}`,
          description: 'The basket ran in whichever account is logged in on kite.zerodha.com in this browser. Check that account\'s orders in Kite. finvesto cannot track them.',
        }
      }
      else if (query.basket === 'cancelled') {
        notice.value = { color: 'warning', title: 'Basket closed without placing orders' }
      }
      else if (query.basket === 'unverified') {
        notice.value = { color: 'warning', title: 'Back from Kite', description: 'Could not confirm which account placed the orders. Check the status below.' }
      }
      else if (query.basket === 'returned') {
        notice.value = { color: 'success', title: 'Back from Kite', description: 'Tracking order status…' }
      }
    }

    if (run.value) {
      await refreshOrders()
      if (hasPending('sell') || hasPending('buy')) startPolling()
    }
  }

  return {
    run, orders, open, busy, notice, proceeds,
    rowsFor, remaining, hasPending,
    start, sendBasket, computeBuys, finish, discard, resume, refreshOrders, startPolling,
  }
}

/** Kite's offsite basket is a top-level form POST from the browser. */
function submitBasketForm(handoff: BasketHandoff) {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = handoff.action
  for (const [name, value] of [['api_key', handoff.apiKey], ['data', handoff.data]] as const) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
}
