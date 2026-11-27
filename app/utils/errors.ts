/** Best human-readable message from a $fetch / h3 error. */
export function errorMessage(e: unknown, fallback = 'Something went wrong'): string {
  const err = e as { data?: { message?: string }, message?: string } | null
  return err?.data?.message || err?.message || fallback
}
