<script setup lang="ts">
import type { PortfolioResponse } from '#shared/types'

const props = defineProps<{ portfolio: PortfolioResponse }>()

const worst = computed(() => {
  const items = props.portfolio.items.filter(i => i.price)
  if (!props.portfolio.totalValue || !items.length) return null
  return items.reduce((a, b) => (Math.abs(b.driftPct) > Math.abs(a.driftPct) ? b : a))
})
</script>

<template>
  <div class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-default bg-border lg:grid-cols-4">
    <div class="bg-default p-4">
      <p class="text-xs font-medium text-muted">Portfolio value</p>
      <p class="mt-1 text-xl font-semibold text-highlighted sm:text-2xl">{{ formatINR(props.portfolio.totalValue) }}</p>
      <p class="mt-0.5 text-xs text-muted">{{ props.portfolio.items.length }} stocks in plan</p>
    </div>
    <div class="bg-default p-4">
      <p class="text-xs font-medium text-muted">Cash in Kite</p>
      <p class="mt-1 text-xl font-semibold text-highlighted sm:text-2xl">{{ formatINR(props.portfolio.availableCash) }}</p>
      <p class="mt-0.5 text-xs text-muted">Available equity margin</p>
    </div>
    <div class="bg-default p-4">
      <p class="text-xs font-medium text-muted">Largest drift</p>
      <p class="mt-1 text-xl font-semibold sm:text-2xl" :class="worst && Math.abs(worst.driftPct) >= DRIFT_TOLERANCE ? 'text-warning' : 'text-highlighted'">
        {{ worst ? `${formatPct(worst.driftPct, { signed: true })} pp` : '—' }}
      </p>
      <p class="mt-0.5 truncate text-xs text-muted">{{ worst ? `${worst.name} vs target` : 'Nothing held yet' }}</p>
    </div>
    <div class="bg-default p-4">
      <p class="text-xs font-medium text-muted">Market</p>
      <p class="mt-1 flex items-center gap-2 text-xl font-semibold text-highlighted sm:text-2xl">
        <span class="size-2 rounded-full" :class="props.portfolio.market.open ? 'bg-success' : 'bg-(--ui-text-dimmed)'" />
        {{ props.portfolio.market.open ? 'Open' : 'Closed' }}
      </p>
      <p class="mt-0.5 text-xs text-muted">{{ props.portfolio.market.label.replace(/^Closed · opens/, 'Opens') }}</p>
    </div>
  </div>
</template>
