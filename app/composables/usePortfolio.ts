import type { PortfolioResponse } from '#shared/types'

/** The portfolio from Kite, shared by every page (one cache entry). */
export function usePortfolio() {
  const { $api } = useNuxtApp()
  return useAsyncData('portfolio', () => $api<PortfolioResponse>('/api/portfolio'))
}

export const LIVE_INTERVAL_MS = 5000
const LIVE_PREF_KEY = 'finvesto:live'

/** Live-price state shown in the header (shared across components). */
export function useLiveState() {
  const enabled = useState('live-enabled', () => {
    if (!import.meta.client) return true
    try {
      return localStorage.getItem(LIVE_PREF_KEY) !== 'off'
    }
    catch {
      return true
    }
  })
  /** Refreshing right now: on, market open, tab visible and nothing blocking. */
  const running = useState('live-running', () => false)
  /** Why it isn't running although switched on (shown as a hint). */
  const idleReason = useState<string | null>('live-idle', () => null)
  const lastError = useState<string | null>('live-error', () => null)

  function setEnabled(on: boolean) {
    enabled.value = on
    try {
      localStorage.setItem(LIVE_PREF_KEY, on ? 'on' : 'off')
    }
    catch {
      // private mode: the switch still works for this visit
    }
  }

  return { enabled, running, idleReason, lastError, setEnabled }
}

/**
 * Re-reads holdings every 5 s while the market is open, so prices stay current.
 * Quiet: no loading state, the old data stays on screen until the new data lands,
 * and a failed refresh keeps the last good data. Stops while the tab is hidden or
 * `blocked()` says so (e.g. while a run is open).
 */
export function useLivePrices(data: Ref<PortfolioResponse | null | undefined>, blocked: () => boolean = () => false) {
  const { $api } = useNuxtApp()
  const { enabled, running, idleReason, lastError } = useLiveState()
  const visible = ref(true)
  const now = ref(Date.now())
  let timer: ReturnType<typeof setInterval> | null = null
  let clock: ReturnType<typeof setInterval> | null = null
  let inFlight = false

  /** Market hours by the clock; the testing override (trading allowed while closed) also counts. */
  const marketOpen = computed(() => {
    const d = data.value
    const override = Boolean(d && d.tradingAllowed && !d.market.open)
    return marketStatus(new Date(now.value)).open || override
  })

  const shouldRun = computed(() => enabled.value && visible.value && marketOpen.value && !blocked() && Boolean(data.value))

  watchEffect(() => {
    idleReason.value = !enabled.value ? null
      : !marketOpen.value ? 'Market closed'
          : blocked() ? 'Paused while a run is open'
            : null
  })

  async function tick() {
    if (inFlight || !shouldRun.value) return
    inFlight = true
    try {
      data.value = await $api<PortfolioResponse>('/api/portfolio')
      lastError.value = null
    }
    catch (e) {
      // 401s are handled by $api (back to login); keep showing the last good data otherwise.
      lastError.value = errorMessage(e, 'Live update failed')
    }
    finally {
      inFlight = false
    }
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
    running.value = false
  }

  watch(shouldRun, (on, was) => {
    stop()
    if (!on) return
    running.value = true
    // Coming back (tab shown, switched on, run closed): catch up straight away.
    if (was === false) void tick()
    timer = setInterval(tick, LIVE_INTERVAL_MS)
  })

  function onVisibility() {
    visible.value = document.visibilityState === 'visible'
  }

  onMounted(() => {
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    clock = setInterval(() => { now.value = Date.now() }, 30_000)
    if (shouldRun.value) {
      running.value = true
      timer = setInterval(tick, LIVE_INTERVAL_MS)
    }
  })

  onBeforeUnmount(() => {
    stop()
    if (clock) clearInterval(clock)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
