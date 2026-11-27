export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const token = session.secure?.accessToken
  if (token) await invalidateQuietly(token)
  await clearUserSession(event)
  return { ok: true }
})
