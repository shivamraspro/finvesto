<script setup lang="ts">
import type { IgnoredHolding, PortfolioResponse } from '#shared/types'
import type { OutsideSellPlan } from '#shared/utils/outside-sells'

/**
 * Holdings outside the portfolio. Ignored by the planner unless picked here to be
 * sold, in which case their proceeds fund the rebalance.
 */
const props = defineProps<{
  ignored: PortfolioResponse['ignored']
  outside: OutsideSellPlan
  /** A run is in progress: picks are frozen into it. */
  locked: boolean
}>()

const { outsidePicks } = useRebalanceSettings()
const open = ref(Object.keys(outsidePicks.value).length > 0)

const picked = (h: IgnoredHolding) => outsidePicks.value[h.symbol] != null
const plannedQty = (h: IgnoredHolding) => props.outside.orders.find(o => o.symbol === h.symbol)?.qty ?? 0

function toggle(h: IgnoredHolding, on: boolean | 'indeterminate') {
  const { [h.symbol]: _, ...rest } = outsidePicks.value
  outsidePicks.value = on === true ? { ...rest, [h.symbol]: h.sellableQty } : rest
}

function setQty(h: IgnoredHolding, qty: number | null | undefined) {
  outsidePicks.value = { ...outsidePicks.value, [h.symbol]: Math.min(Math.max(0, Math.floor(qty ?? 0)), h.sellableQty) }
}

function clearAll() {
  outsidePicks.value = {}
}
</script>

<template>
  <UCollapsible v-if="props.ignored.count" v-model:open="open" class="border-t border-default">
    <button type="button" class="group flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-muted hover:text-default">
      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
      <span>
        {{ props.ignored.count }} holding{{ props.ignored.count === 1 ? '' : 's' }} not in your portfolio
        <span class="text-dimmed">· {{ formatINR(props.ignored.value) }} ·</span>
        <span v-if="props.outside.orders.length" class="font-medium text-error">
          selling {{ props.outside.orders.length }} for ≈{{ formatINR(props.outside.gross) }}
        </span>
        <span v-else class="text-dimmed">ignored</span>
      </span>
    </button>
    <template #content>
      <div class="px-4 pb-4 sm:ps-10">
        <p class="mb-3 text-xs text-muted">
          These don't count towards your targets. Tick any you want to sell: they're sold in step 1 with the other sells, and the money funds the rebalance.
        </p>
        <ul class="divide-y divide-default rounded-md border border-default text-sm">
          <li
            v-for="h in props.ignored.holdings"
            :key="h.symbol"
            class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_6rem_7rem_13rem]"
            :class="picked(h) && 'bg-error/5'"
          >
            <UCheckbox
              :model-value="picked(h)"
              :disabled="props.locked || h.sellableQty === 0 || !h.price"
              :label="h.symbol"
              :description="h.sellableQty < h.qty ? `${formatQty(h.sellableQty)} of ${formatQty(h.qty)} sellable now` : undefined"
              :ui="{ label: 'font-medium text-highlighted' }"
              @update:model-value="toggle(h, $event)"
            />
            <span class="text-right text-muted">{{ formatQty(h.qty) }} sh</span>
            <span class="hidden text-right text-muted sm:block">{{ formatINR(h.value) }}</span>
            <div v-if="picked(h)" class="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
              <span class="text-xs text-muted">Sell</span>
              <UInputNumber
                :model-value="outsidePicks[h.symbol]"
                :min="1"
                :max="h.sellableQty"
                :disabled="props.locked"
                size="xs"
                class="w-24"
                :aria-label="`Shares of ${h.symbol} to sell`"
                @update:model-value="setQty(h, $event)"
              />
              <span class="w-20 text-right text-xs text-highlighted">≈{{ formatINR(plannedQty(h) * h.price) }}</span>
            </div>
            <span v-else class="hidden sm:block" />
          </li>
        </ul>
        <div v-if="props.outside.orders.length && !props.locked" class="mt-2 flex justify-end">
          <UButton label="Clear selection" size="xs" color="neutral" variant="ghost" @click="clearAll" />
        </div>
      </div>
    </template>
  </UCollapsible>
</template>
