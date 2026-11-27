import { describe, expect, it } from 'vitest'
import { isRunId, newRunId, parseRunTag, runTag } from '../shared/utils/tags'
import { marketStatus, nextKiteTokenExpiry } from '../shared/utils/time'

describe('run tags', () => {
  it('fit Kite basket tags (≤ 8 alphanumeric chars) and round-trip', () => {
    for (let i = 0; i < 100; i++) {
      const runId = newRunId()
      expect(isRunId(runId)).toBe(true)
      for (const phase of ['sell', 'buy'] as const) {
        const tag = runTag(runId, phase)
        expect(tag).toMatch(/^[a-z0-9]{1,8}$/)
        expect(parseRunTag(tag)).toEqual({ runId, phase })
      }
    }
  })

  it('ignores foreign tags', () => {
    expect(parseRunTag(null)).toBeNull()
    expect(parseRunTag('algo123')).toBeNull()
    expect(parseRunTag('fvabcdex')).toBeNull()
  })
})

describe('IST time helpers', () => {
  // 2026-11-27 is a Friday.
  const ist = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`)

  it('expires the Kite session at the next 06:00 IST', () => {
    expect(nextKiteTokenExpiry(ist('2026-11-27', '05:59')).toISOString()).toBe(ist('2026-11-27', '06:00').toISOString())
    expect(nextKiteTokenExpiry(ist('2026-11-27', '06:00')).toISOString()).toBe(ist('2026-11-28', '06:00').toISOString())
    expect(nextKiteTokenExpiry(ist('2026-11-27', '23:30')).toISOString()).toBe(ist('2026-11-28', '06:00').toISOString())
  })

  it('knows the NSE session window', () => {
    expect(marketStatus(ist('2026-11-27', '09:14')).open).toBe(false)
    expect(marketStatus(ist('2026-11-27', '09:15')).open).toBe(true)
    expect(marketStatus(ist('2026-11-27', '15:29')).open).toBe(true)
    expect(marketStatus(ist('2026-11-27', '15:30'))).toEqual({ open: false, label: 'Closed · opens Mon 09:15' })
    expect(marketStatus(ist('2026-11-28', '11:00')).label).toBe('Closed · opens Mon 09:15')
    expect(marketStatus(ist('2026-11-26', '08:00')).label).toBe('Closed · opens today 09:15')
  })
})
