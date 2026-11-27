import { randomUUID } from 'node:crypto'

/** Starts Kite login. A random `state`, echoed back via `redirect_params`, guards the callback. */
export default defineEventHandler((event) => {
  const { kiteApiKey } = useRuntimeConfig(event)
  if (!kiteApiKey) throw createError({ statusCode: 500, message: 'NUXT_KITE_API_KEY is not set' })

  const state = randomUUID()
  setCookie(event, STATE_COOKIE, state, authCookieOptions(10 * 60))

  const params = new URLSearchParams({ v: '3', api_key: kiteApiKey, redirect_params: `state=${state}` })
  return sendRedirect(event, `${KITE_LOGIN_URL}?${params}`)
})
