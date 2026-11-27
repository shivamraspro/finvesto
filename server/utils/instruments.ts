import type { KiteConnect } from 'kiteconnect'
import type { Exchange } from '#shared/types'

type Kite = InstanceType<typeof KiteConnect>

export interface InstrumentInfo {
  /** Previous close from Kite's daily instrument dump (not live). */
  lastPrice: number
  tickSize: number
}

interface CacheEntry {
  map: Map<string, InstrumentInfo>
  expiresAt: number
}

const cache = new Map<Exchange, CacheEntry>()
const inflight = new Map<Exchange, Promise<Map<string, InstrumentInfo>>>()

/** Kite regenerates the dump daily around 08:00 IST (02:30 UTC). */
function nextRefresh(now = Date.now()) {
  const d = new Date(now)
  const at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 2, 30)
  return at > now ? at : at + 86_400_000
}

/**
 * Equity instruments for an exchange, keyed by tradingsymbol. Cached in memory
 * until the next daily refresh. Returns an empty map if Kite refuses the call
 * (e.g. the plan lacks access), so callers degrade to "no price".
 */
export async function getInstruments(kite: Kite, exchange: Exchange): Promise<Map<string, InstrumentInfo>> {
  const hit = cache.get(exchange)
  if (hit && hit.expiresAt > Date.now()) return hit.map

  let pending = inflight.get(exchange)
  if (!pending) {
    pending = (async () => {
      try {
        const rows = await kite.getInstruments(exchange)
        const map = new Map<string, InstrumentInfo>()
        for (const row of rows) {
          if (row.instrument_type !== 'EQ') continue
          map.set(row.tradingsymbol, { lastPrice: Number(row.last_price) || 0, tickSize: Number(row.tick_size) || 0.05 })
        }
        cache.set(exchange, { map, expiresAt: nextRefresh() })
        return map
      }
      catch (e) {
        console.warn(`[finvesto] instrument dump for ${exchange} unavailable:`, (e as { message?: string })?.message ?? e)
        // Retry in 10 minutes rather than hammering Kite on every page load.
        const empty = new Map<string, InstrumentInfo>()
        cache.set(exchange, { map: empty, expiresAt: Date.now() + 10 * 60_000 })
        return empty
      }
      finally {
        inflight.delete(exchange)
      }
    })()
    inflight.set(exchange, pending)
  }
  return pending
}
