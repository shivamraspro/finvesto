/**
 * `$api`: $fetch for our server routes. A 401 means Kite expired the session
 * (daily at 6 AM) — refresh the local session state and go to the login page.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const session = useUserSession()

  const api = $fetch.create({
    onResponseError({ response }) {
      if (response.status !== 401) return
      void nuxtApp.runWithContext(async () => {
        await session.fetch()
        await navigateTo({ path: '/login', query: { error: 'expired' } })
      })
    },
  })

  return { provide: { api } }
})
