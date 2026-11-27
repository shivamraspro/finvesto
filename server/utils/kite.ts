import { KiteConnect } from 'kiteconnect'
import type { H3Event } from 'h3'

/** Shape of errors the Kite SDK rejects with. */
interface KiteError {
  error_type?: string
  message?: string
}

export const KITE_LOGIN_URL = 'https://kite.zerodha.com/connect/login'
export const KITE_BASKET_URL = 'https://kite.zerodha.com/connect/basket'

export function kiteClient(accessToken?: string) {
  const { kiteApiKey, kiteApiRoot } = useRuntimeConfig()
  if (!kiteApiKey) {
    throw createError({ statusCode: 500, message: 'NUXT_KITE_API_KEY is not set', data: { code: 'misconfigured' } })
  }
  return new KiteConnect({ api_key: kiteApiKey, access_token: accessToken, root: kiteApiRoot || undefined })
}

/** Kite client for the logged-in user; throws 401 when there is no usable session. */
export async function useKite(event: H3Event) {
  const session = await requireUserSession(event)
  const token = session.secure?.accessToken
  if (!token) {
    await clearUserSession(event)
    throw sessionExpired()
  }
  return { kite: kiteClient(token), user: session.user }
}

/**
 * Runs a Kite call and maps SDK failures to HTTP errors. A TokenException
 * (Kite's daily 6 AM reset, or a logout elsewhere) clears our session too.
 */
export async function kiteCall<T>(event: H3Event, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  }
  catch (e) {
    if (isError(e)) throw e
    const err = (e ?? {}) as KiteError
    if (err.error_type === 'TokenException') {
      await clearUserSession(event)
      throw sessionExpired()
    }
    throw createError({
      statusCode: 502,
      statusMessage: 'Kite API error',
      message: err.message || 'Kite request failed',
      data: { code: 'kite_error', errorType: err.error_type ?? 'Unknown' },
    })
  }
}

export function sessionExpired() {
  return createError({
    statusCode: 401,
    statusMessage: 'Session expired',
    message: 'Your Kite session has expired. Kite resets sessions daily at 6 AM.',
    data: { code: 'kite_session_expired' },
  })
}
