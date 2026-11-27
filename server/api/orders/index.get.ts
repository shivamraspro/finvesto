import type { RunOrder, Side } from '#shared/types'

/** Today's Kite orders that belong to a finvesto run, identified by tag. */
export default defineEventHandler(async (event): Promise<RunOrder[]> => {
  const { runId } = getQuery(event)
  if (!isRunId(runId)) throw createError({ statusCode: 400, message: 'Invalid runId' })

  const { kite } = await useKite(event)
  const orders = await kiteCall(event, () => kite.getOrders())

  return orders.flatMap((o) => {
    const tags = [o.tag, ...(o.tags ?? [])]
    const match = tags.map(parseRunTag).find(t => t?.runId === runId)
    if (!match) return []
    return [{
      orderId: o.order_id,
      symbol: o.tradingsymbol,
      exchange: o.exchange,
      side: o.transaction_type as Side,
      phase: match.phase,
      qty: o.quantity,
      filledQty: o.filled_quantity,
      avgPrice: o.average_price,
      status: o.status,
      statusMessage: o.status_message,
      placedAt: o.order_timestamp ? new Date(o.order_timestamp).toISOString() : null,
    }]
  })
})
