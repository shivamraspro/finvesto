import type { Phase } from '../types'

/**
 * Orders are tagged `fv<runId><s|b>` so a run can be rebuilt from Kite's order book.
 * Kite's basket allows tags of at most 8 alphanumeric chars: 2 + 5 + 1 = 8.
 */
const RUN_ID_LENGTH = 5
const RUN_ID_RE = /^[a-z0-9]{5}$/
const TAG_RE = /^fv([a-z0-9]{5})([sb])$/

export function newRunId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = crypto.getRandomValues(new Uint8Array(RUN_ID_LENGTH))
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('')
}

export function isRunId(value: unknown): value is string {
  return typeof value === 'string' && RUN_ID_RE.test(value)
}

export function runTag(runId: string, phase: Phase): string {
  if (!isRunId(runId)) throw new Error(`Invalid run id: ${runId}`)
  return `fv${runId}${phase === 'sell' ? 's' : 'b'}`
}

export function parseRunTag(tag: string | null | undefined): { runId: string, phase: Phase } | null {
  const match = tag ? TAG_RE.exec(tag) : null
  if (!match) return null
  return { runId: match[1]!, phase: match[2] === 's' ? 'sell' : 'buy' }
}
