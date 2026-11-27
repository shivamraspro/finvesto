/**
 * Kite's single registered redirect URL. Two flows land here:
 *  - Login: carries our `state` (via redirect_params) → start a session.
 *  - Basket return: no state, but a `fv_pending` cookie set when the basket
 *    was sent → verify the account that placed the orders, return to the run.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const requestToken = typeof query.request_token === 'string' ? query.request_token : null
  const success = query.status === 'success'
  const state = typeof query.state === 'string' ? query.state : null

  if (state) {
    const expected = getCookie(event, STATE_COOKIE)
    deleteCookie(event, STATE_COOKIE, authCookieOptions(0))
    if (!expected || expected !== state) return sendRedirect(event, '/login?error=state')
    if (!success || !requestToken) return sendRedirect(event, '/login?error=cancelled')

    let session
    try {
      session = await exchangeRequestToken(requestToken)
    }
    catch (e) {
      console.error('[finvesto] token exchange failed', e)
      return sendRedirect(event, '/login?error=exchange')
    }

    const portfolio = await getUserPortfolio(session.user_id)
    if (!portfolio) {
      await invalidateQuietly(session.access_token)
      return sendRedirect(event, `/login?error=not_allowed&user=${encodeURIComponent(session.user_id)}`)
    }
    await startKiteSession(event, session)
    return sendRedirect(event, '/')
  }

  const pending = readPendingBasket(event)
  if (pending) {
    deleteCookie(event, PENDING_COOKIE, authCookieOptions(0))
    const back = new URLSearchParams({ run: pending.runId, phase: pending.phase })
    if (!success) {
      back.set('basket', 'cancelled')
      return sendRedirect(event, `/?${back}`)
    }
    if (!requestToken) {
      back.set('basket', 'unverified')
      return sendRedirect(event, `/?${back}`)
    }

    let session
    try {
      session = await exchangeRequestToken(requestToken)
    }
    catch (e) {
      console.error('[finvesto] basket token exchange failed', e)
      back.set('basket', 'unverified')
      return sendRedirect(event, `/?${back}`)
    }

    // The basket executes in whichever account is logged into Kite web.
    if (session.user_id.toUpperCase() !== pending.userId) {
      await invalidateQuietly(session.access_token)
      back.set('mismatch', session.user_id.toUpperCase())
      return sendRedirect(event, `/?${back}`)
    }
    await startKiteSession(event, session)
    back.set('basket', 'returned')
    return sendRedirect(event, `/?${back}`)
  }

  return sendRedirect(event, '/login?error=state')
})
