<script setup lang="ts">
import type { HoldingRowView, HoldingSort, HoldingSortKey } from '~/utils/holdings-view'

/** Every Kite holding, laid out like Kite's own holdings screen, with live prices. */
const { data, status, error, refresh } = await usePortfolio()
useLivePrices(data)

const refreshing = computed(() => status.value === 'pending')
const rows = computed(() => holdingRows(data.value?.holdings ?? []))

// ── Filters ────────────────────────────────────────────────────────────────
type Scope = 'all' | 'plan' | 'outside'
const scope = ref<Scope>('plan')
const query = ref('')
const counts = computed(() => ({
  all: rows.value.length,
  plan: rows.value.filter(r => r.inPortfolio).length,
  outside: rows.value.filter(r => !r.inPortfolio).length,
}))
const scopes = computed(() => [
  { label: `All ${counts.value.all}`, value: 'all' },
  { label: `Portfolio ${counts.value.plan}`, value: 'plan' },
  { label: `Others ${counts.value.outside}`, value: 'outside' },
])
// ⌘K (macOS) / Ctrl+K (Windows, Linux) jumps to the search box.
const search = useTemplateRef<{ inputRef?: HTMLInputElement | null }>('search')
defineShortcuts({
  meta_k: {
    usingInput: true,
    handler: () => {
      search.value?.inputRef?.focus()
      search.value?.inputRef?.select()
    },
  },
})

/** The tab sets what the whole page is about: the totals and the table. */
const inScope = computed(() => rows.value.filter(r => scope.value === 'all' || (scope.value === 'plan') === r.inPortfolio))
/** Search only narrows the table rows. */
const filtered = computed(() => {
  const q = query.value.trim().toUpperCase()
  return q ? inScope.value.filter(r => r.symbol.includes(q) || (r.name ?? '').toUpperCase().includes(q)) : inScope.value
})
const summary = computed(() => holdingsSummary(inScope.value))

// ── Sorting (remembered) ───────────────────────────────────────────────────
const SORT_KEY = 'finvesto:holdings-sort'
const sort = ref<HoldingSort | null>((() => {
  try {
    return JSON.parse(localStorage.getItem(SORT_KEY) ?? 'null') as HoldingSort | null
  }
  catch { return null }
})())
watch(sort, (s) => {
  try { localStorage.setItem(SORT_KEY, JSON.stringify(s)) }
  catch { /* sorting still works for this visit */ }
})
const sorted = computed(() => sortHoldingRows(filtered.value, sort.value))
const toggle = (key: HoldingSortKey) => { sort.value = nextHoldingSort(sort.value, key) }
const sortIcon = (key: HoldingSortKey) =>
  sort.value?.key !== key ? 'i-lucide-chevrons-up-down' : sort.value.dir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'
const ariaSort = (key: HoldingSortKey) => (sort.value?.key !== key ? 'none' : sort.value.dir === 'asc' ? 'ascending' : 'descending')

const columns: { key: HoldingSortKey, label: string, width: string, align: 'left' | 'right', divider?: boolean }[] = [
  { key: 'symbol', label: 'Instrument', width: '16%', align: 'left' },
  { key: 'qty', label: 'Qty.', width: '7%', align: 'right' },
  { key: 'avgPrice', label: 'Avg. cost', width: '10%', align: 'right' },
  { key: 'ltp', label: 'LTP', width: '10%', align: 'right' },
  { key: 'invested', label: 'Invested', width: '12%', align: 'right', divider: true },
  { key: 'curValue', label: 'Cur. val', width: '12%', align: 'right' },
  { key: 'pnl', label: 'P&L', width: '12%', align: 'right' },
  { key: 'netChgPct', label: 'Net chg.', width: '10%', align: 'right' },
  { key: 'dayChgPct', label: 'Day chg.', width: '11%', align: 'right' },
]

// ── Price ticks: flash the LTP green/red when it moves ─────────────────────
const flash = ref<Record<string, 'up' | 'down'>>({})
const timers = new Map<string, ReturnType<typeof setTimeout>>()
watch(rows, (now, before) => {
  if (!before?.length) return
  const prev = new Map(before.map(r => [r.symbol, r.ltp]))
  for (const r of now) {
    const p = prev.get(r.symbol)
    if (p == null || p === r.ltp) continue
    flash.value = { ...flash.value, [r.symbol]: r.ltp > p ? 'up' : 'down' }
    clearTimeout(timers.get(r.symbol))
    timers.set(r.symbol, setTimeout(() => {
      const { [r.symbol]: _, ...rest } = flash.value
      flash.value = rest
    }, 1200))
  }
})
onBeforeUnmount(() => timers.forEach(clearTimeout))

const tone = (v: number | null | undefined) => (v == null || Math.abs(v) < 0.005 ? 'text-muted' : v > 0 ? 'text-success' : 'text-error')
const pct = (v: number | null) => (v == null ? '—' : `${formatPct(v, { signed: true, digits: 2 })}%`)
const money = (v: number) => formatPrice(v)
</script>

<template>
  <div class="min-h-dvh bg-default">
    <AppHeader :portfolio-name="data?.portfolioName" :fetched-at="data?.fetchedAt" :refreshing="refreshing" @refresh="refresh()" />

    <main class="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="Could not load your holdings"
        :description="errorMessage(error)"
        :actions="[{ label: 'Try again', color: 'neutral', variant: 'outline', onClick: () => refresh() }]"
      />

      <template v-if="data">
        <!-- Scope first: it changes the totals and the table below -->
        <UTabs v-model="scope" :items="scopes" :content="false" size="sm" color="neutral" class="w-fit" aria-label="Show holdings" />

        <!-- Summary, as on Kite -->
        <div class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-default bg-border lg:grid-cols-4">
          <div class="bg-default p-4">
            <p class="text-xs font-medium text-muted">Total investment</p>
            <p class="mt-1 text-xl font-semibold text-highlighted sm:text-2xl"><Amount :value="summary.invested" /></p>
          </div>
          <div class="bg-default p-4">
            <p class="text-xs font-medium text-muted">Current value</p>
            <p class="mt-1 text-xl font-semibold text-highlighted sm:text-2xl"><Amount :value="summary.curValue" /></p>
          </div>
          <div class="bg-default p-4">
            <p class="text-xs font-medium text-muted">Day's P&amp;L</p>
            <p class="mt-1 flex flex-wrap items-center gap-2 text-xl font-semibold sm:text-2xl" :class="tone(summary.dayPnl)">
              <Amount :value="summary.dayPnl" />
              <UBadge :color="summary.dayPnl >= 0 ? 'success' : 'error'" variant="subtle" size="sm" :label="pct(summary.dayPnlPct)" />
            </p>
          </div>
          <div class="bg-default p-4">
            <p class="text-xs font-medium text-muted">Total P&amp;L</p>
            <p class="mt-1 flex flex-wrap items-center gap-2 text-xl font-semibold sm:text-2xl" :class="tone(summary.pnl)">
              <Amount :value="summary.pnl" />
              <UBadge :color="summary.pnl >= 0 ? 'success' : 'error'" variant="subtle" size="sm" :label="pct(summary.pnlPct)" />
            </p>
          </div>
        </div>

        <section class="overflow-hidden rounded-lg border border-default bg-default">
          <div class="flex flex-wrap items-center gap-3 border-b border-default p-3">
            <UInput
              ref="search"
              v-model="query"
              icon="i-lucide-search"
              placeholder="Search"
              size="sm"
              class="ms-auto w-full sm:w-56"
              aria-label="Search holdings"
              aria-keyshortcuts="Meta+K Control+K"
              @keydown.esc="($event.target as HTMLInputElement).blur()"
            >
              <template #trailing>
                <div class="hidden items-center gap-0.5 sm:flex">
                  <UKbd value="meta" size="sm" />
                  <UKbd value="K" size="sm" />
                </div>
              </template>
            </UInput>
          </div>

          <!-- Desktop -->
          <div class="hidden overflow-x-auto md:block">
            <table class="w-full min-w-[60rem] table-fixed text-sm">
              <thead>
                <tr class="border-b border-default text-xs text-muted [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                  <th
                    v-for="col in columns"
                    :key="col.key"
                    :style="{ width: col.width }"
                    :class="[col.align === 'right' ? 'text-right' : 'text-left', col.divider && 'border-l border-default']"
                    :aria-sort="ariaSort(col.key)"
                  >
                    <button
                      type="button"
                      class="group inline-flex items-center gap-1 rounded hover:text-highlighted focus-visible:outline-2 focus-visible:outline-primary"
                      :class="[col.align === 'right' && 'flex-row-reverse', sort?.key === col.key && 'text-highlighted']"
                      @click="toggle(col.key)"
                    >
                      {{ col.label }}
                      <UIcon :name="sortIcon(col.key)" class="size-3.5 shrink-0" :class="sort?.key === col.key ? 'text-primary' : 'opacity-0 group-hover:opacity-60'" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-default">
                <tr v-for="r in sorted" :key="r.symbol" class="hover:bg-elevated/40 [&>td]:px-4 [&>td]:py-3 [&>td]:text-right">
                  <td class="!text-left">
                    <div class="flex items-center gap-1.5 font-medium text-highlighted">
                      {{ r.symbol }}
                      <UBadge v-if="r.t1Qty" :label="`T1 ${formatQty(r.t1Qty)}`" size="xs" color="neutral" variant="soft" />
                    </div>
                    <div class="mt-0.5 truncate text-xs text-muted">
                      {{ r.inPortfolio ? r.name : 'Not in portfolio' }}
                    </div>
                  </td>
                  <td>{{ formatQty(r.qty) }}</td>
                  <td>{{ formatPrice(r.avgPrice) }}</td>
                  <td>
                    <span
                      class="rounded px-1 -mx-1 transition-colors duration-700"
                      :class="flash[r.symbol] === 'up' ? 'bg-success/20 text-success' : flash[r.symbol] === 'down' ? 'bg-error/20 text-error' : ''"
                    >{{ formatPrice(r.ltp) }}</span>
                  </td>
                  <td class="border-l border-default">{{ money(r.invested) }}</td>
                  <td>{{ money(r.curValue) }}</td>
                  <td class="font-medium" :class="tone(r.pnl)">{{ money(r.pnl) }}</td>
                  <td class="text-xs" :class="tone(r.netChgPct)">{{ pct(r.netChgPct) }}</td>
                  <td class="text-xs" :class="tone(r.dayChgPct)">{{ pct(r.dayChgPct) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Mobile -->
          <ul class="divide-y divide-default md:hidden">
            <li v-for="r in sorted" :key="r.symbol" class="space-y-1.5 p-4 text-sm">
              <div class="flex items-baseline justify-between gap-3">
                <span class="text-xs text-muted">Qty. {{ formatQty(r.qty) }} · Avg. {{ formatPrice(r.avgPrice) }}</span>
                <span class="text-xs" :class="tone(r.netChgPct)">{{ pct(r.netChgPct) }}</span>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <span class="font-medium text-highlighted">{{ r.symbol }}
                  <UBadge v-if="!r.inPortfolio" label="not in portfolio" size="xs" color="neutral" variant="soft" class="ms-1" />
                </span>
                <span class="font-medium" :class="tone(r.pnl)">{{ money(r.pnl) }}</span>
              </div>
              <div class="flex items-baseline justify-between gap-3 text-xs text-muted">
                <span>Invested {{ money(r.invested) }}</span>
                <span>
                  LTP <span :class="flash[r.symbol] === 'up' ? 'text-success' : flash[r.symbol] === 'down' ? 'text-error' : 'text-default'">{{ formatPrice(r.ltp) }}</span>
                  <span :class="tone(r.dayChgPct)"> ({{ pct(r.dayChgPct) }})</span>
                </span>
              </div>
            </li>
          </ul>

          <p v-if="!sorted.length" class="p-8 text-center text-sm text-muted">
            {{ rows.length ? 'No holdings match.' : 'No holdings in this Kite account.' }}
          </p>
        </section>
      </template>

      <div v-else-if="!error" class="space-y-6">
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <USkeleton v-for="i in 4" :key="i" class="h-24" />
        </div>
        <USkeleton class="h-96" />
      </div>
    </main>
  </div>
</template>
