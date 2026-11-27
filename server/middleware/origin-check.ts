/**
 * The session cookie is SameSite=Lax (required for the cross-site return from
 * Kite), so state-changing API calls also require a same-origin Origin header.
 */
export default defineEventHandler((event) => {
  const method = event.method
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return
  if (!event.path.startsWith('/api/')) return

  const origin = getRequestHeader(event, 'origin')
  const host = getRequestHost(event, { xForwardedHost: true })
  if (!origin) return // non-browser clients; the cookie still has to be valid
  let originHost: string | null = null
  try {
    originHost = new URL(origin).host
  }
  catch {
    // malformed
  }
  if (originHost !== host) {
    throw createError({ statusCode: 403, message: 'Cross-origin request blocked' })
  }
})
