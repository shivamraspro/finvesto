import { setCookie, type H3Event } from 'h3'

type CookieOptions = NonNullable<Parameters<typeof setCookie>[3]>

interface KiteSessionData {
  user_id: string
  user_name: string
  user_shortname: string
  access_token: string
}

/** Exchanges a Kite `request_token` (valid for a few minutes) for an access token. */
export async function exchangeRequestToken(requestToken: string): Promise<KiteSessionData> {
  const { kiteApiSecret } = useRuntimeConfig()
  if (!kiteApiSecret) throw new Error('NUXT_KITE_API_SECRET is not set')
  return kiteClient().generateSession(requestToken, kiteApiSecret)
}

/** Stores the Kite session in the sealed cookie, expiring when Kite expires the token. */
export async function startKiteSession(event: H3Event, s: KiteSessionData) {
  const now = new Date()
  const expiresAt = nextKiteTokenExpiry(now)
  await replaceUserSession(
    event,
    {
      user: { userId: s.user_id.toUpperCase(), userName: s.user_name, shortName: s.user_shortname },
      secure: { accessToken: s.access_token },
      loggedInAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    },
    { maxAge: Math.max(60, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)) },
  )
}

/** Best-effort logout of a token we decided not to keep. */
export async function invalidateQuietly(accessToken: string) {
  try {
    await kiteClient(accessToken).invalidateAccessToken(accessToken)
  }
  catch {
    // The token expires at 6 AM regardless.
  }
}

// Short-lived cookies scoped to the auth routes.
export const STATE_COOKIE = 'fv_state'
export const PENDING_COOKIE = 'fv_pending'

export function authCookieOptions(maxAge: number): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: !import.meta.dev, path: '/api/auth', maxAge }
}

export interface PendingBasket {
  runId: string
  phase: 'sell' | 'buy'
  userId: string
}

export function readPendingBasket(event: H3Event): PendingBasket | null {
  const raw = getCookie(event, PENDING_COOKIE)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<PendingBasket>
    if (isRunId(value.runId) && (value.phase === 'sell' || value.phase === 'buy') && typeof value.userId === 'string') {
      return value as PendingBasket
    }
  }
  catch {
    // fall through
  }
  return null
}
