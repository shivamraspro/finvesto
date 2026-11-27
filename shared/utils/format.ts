const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const int = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** ₹1,23,456 (or ₹1,23,456.78 with `paise`). */
export function formatINR(value: number | null | undefined, opts: { paise?: boolean } = {}): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return (opts.paise ? inr2 : inr0).format(value)
}

/** 1,512.40 — prices without the currency symbol. */
export function formatPrice(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return num2.format(value)
}

export function formatQty(value: number): string {
  return int.format(value)
}

/** 12.3% ; with `signed`, +1.2 / −0.4 (percentage points). */
export function formatPct(value: number | null | undefined, opts: { signed?: boolean, digits?: number } = {}): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const digits = opts.digits ?? 1
  const abs = Math.abs(value).toFixed(digits)
  if (!opts.signed) return `${value < 0 ? '−' : ''}${abs}%`
  if (Number(abs) === 0) return `0.${'0'.repeat(digits)}`
  return `${value > 0 ? '+' : '−'}${abs}`
}

/** 10:42 IST */
export function formatTimeIST(iso: string | Date, seconds = false): string {
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date(iso)) + ' IST'
}
