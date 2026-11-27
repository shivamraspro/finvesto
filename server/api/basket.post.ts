import { z } from 'zod'
import type { BasketHandoff } from '#shared/types'

const bodySchema = z.object({
  runId: z.string().refine(isRunId, 'invalid run id'),
  phase: z.enum(['sell', 'buy']),
  orders: z
    .array(z.object({
      symbol: z.string().trim().toUpperCase(),
      side: z.enum(['BUY', 'SELL']),
      qty: z.number().int().positive(),
    }))
    .min(1)
    // Kite's basket accepts at most 10 orders; the client splits larger phases.
    .max(10),
})

function reject(message: string, statusCode = 422): never {
  throw createError({ statusCode, message, data: { code: 'basket_rejected' } })
}

/**
 * Validates a chunk of a run's orders against the user's config and live
 * holdings, then returns the form fields for Kite's offsite basket. Sets a
 * short-lived cookie so the callback can recognise the return from Kite.
 */
export default defineEventHandler(async (event): Promise<BasketHandoff> => {
  const body = await readValidatedBody(event, bodySchema.parse)
  const config = useRuntimeConfig(event)

  if (!config.allowClosedMarket && !marketStatus().open) reject('The market is closed. Orders can be sent between 09:15 and 15:30 IST on trading days.', 409)

  const { user, built } = await loadLivePortfolio(event)
  const items = new Map(built.items.map(i => [i.symbol, i]))
  // Holdings outside the portfolio may be sold (to raise funds), never bought.
  const outside = new Map(built.ignored.holdings.map(h => [h.symbol, h]))
  const expectedSide = body.phase === 'sell' ? 'SELL' : 'BUY'
  const seen = new Set<string>()
  const orderType = config.basketOrderType === 'LIMIT' ? 'LIMIT' : 'MARKET'
  const bufferPct = Number(config.limitBufferPct) || 0
  const tag = runTag(body.runId, body.phase)

  const basket = body.orders.map((order) => {
    if (order.side !== expectedSide) reject(`The ${body.phase} step can only contain ${expectedSide} orders.`)
    const held = outside.get(order.symbol)
    const item = items.get(order.symbol)
      ?? (order.side === 'SELL' && held
        ? { symbol: held.symbol, exchange: held.exchange, sellableQty: held.sellableQty, price: held.price, tickSize: 0.05 }
        : undefined)
    if (!item) reject(held ? `${order.symbol} is not in your portfolio, so it can only be sold.` : `${order.symbol} is not in your portfolio.`)
    if (seen.has(order.symbol)) reject(`${order.symbol} appears more than once.`)
    seen.add(order.symbol)
    if (order.side === 'SELL' && order.qty > item.sellableQty) {
      reject(`Cannot sell ${order.qty} ${order.symbol}: only ${item.sellableQty} sellable.`)
    }

    let price: number | undefined
    if (orderType === 'LIMIT') {
      if (!item.price) reject(`No price for ${order.symbol} to set a limit.`)
      const factor = order.side === 'BUY' ? 1 + bufferPct / 100 : 1 - bufferPct / 100
      price = roundToTick(item.price * factor, item.tickSize, order.side === 'BUY' ? 'up' : 'down')
    }

    return {
      variety: 'regular',
      tradingsymbol: item.symbol,
      exchange: item.exchange,
      transaction_type: order.side,
      order_type: orderType,
      product: 'CNC',
      quantity: order.qty,
      ...(price ? { price } : {}),
      readonly: true,
      tag,
    }
  })

  setCookie(event, PENDING_COOKIE, JSON.stringify({ runId: body.runId, phase: body.phase, userId: user.userId }), authCookieOptions(30 * 60))

  return { action: KITE_BASKET_URL, apiKey: config.kiteApiKey, data: JSON.stringify(basket) }
})

function roundToTick(value: number, tick: number, direction: 'up' | 'down') {
  const t = tick > 0 ? tick : 0.05
  const steps = direction === 'up' ? Math.ceil(value / t - 1e-9) : Math.floor(value / t + 1e-9)
  return Number((steps * t).toFixed(2))
}
