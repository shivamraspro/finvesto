<script setup lang="ts">
import type { RebalanceMode } from '#shared/types'

const props = defineProps<{ availableCash: number | null }>()
const { settings, persistAdvanced } = useRebalanceSettings()

const modes = [
  { label: 'Full rebalance', value: 'full', icon: 'i-lucide-arrow-left-right' },
  { label: 'Buy only', value: 'buy-only', icon: 'i-lucide-plus' },
]
const MODE_HELP: Record<RebalanceMode, string> = {
  'full': 'Buys and sells to bring every stock as close to its target as whole shares allow. Drag a handle on the allocation bars to change a trade.',
  'buy-only': 'Never sells. Invests the added money in the most underweight stocks.',
}
const mode = computed({
  get: () => settings.value.mode,
  set: (v: string | number) => { settings.value.mode = v as RebalanceMode },
})

const inr = { style: 'currency', currency: 'INR', maximumFractionDigits: 0 } as const
const add = (amount: number) => { settings.value.extraCash = (settings.value.extraCash || 0) + amount }
const allCash = computed(() => Math.max(0, Math.floor(props.availableCash ?? 0)))

watch(() => [settings.value.minTradeValue, settings.value.cashBufferPct], persistAdvanced)
</script>

<template>
  <div class="flex flex-wrap items-end gap-x-6 gap-y-4 border-b border-default p-4">
    <UFormField label="Add money">
      <div class="flex flex-wrap items-center gap-1.5">
        <UInputNumber
          v-model="settings.extraCash"
          :min="0"
          :step="1000"
          :format-options="inr"
          locale="en-IN"
          :increment="false"
          :decrement="false"
          class="w-36"
          aria-label="Money to add"
        />
        <UButton label="+50k" size="xs" color="neutral" variant="soft" @click="add(50_000)" />
        <UButton label="+1L" size="xs" color="neutral" variant="soft" @click="add(1_00_000)" />
        <UTooltip :text="`Use all cash in Kite (${formatINR(allCash)})`">
          <UButton label="All cash" size="xs" color="neutral" variant="soft" :disabled="!allCash" @click="settings.extraCash = allCash" />
        </UTooltip>
        <!-- kept in place (invisible when empty) so nothing shifts as money is added -->
        <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" aria-label="Clear" :class="!settings.extraCash && 'invisible'" @click="settings.extraCash = 0" />
      </div>
    </UFormField>

    <UFormField label="Mode">
      <UTabs v-model="mode" :items="modes" :content="false" size="xs" color="neutral" />
    </UFormField>

    <UPopover :content="{ align: 'start' }">
      <UButton icon="i-lucide-sliders-horizontal" label="Advanced" color="neutral" variant="ghost" size="sm" />
      <template #content>
        <div class="w-72 space-y-4 p-4">
          <UFormField label="Skip trades below" help="Avoids tiny orders whose charges outweigh the benefit.">
            <UInputNumber v-model="settings.minTradeValue" :min="0" :step="500" :format-options="inr" locale="en-IN" class="w-full" />
          </UFormField>
          <UFormField label="Cash buffer (%)" help="Held back from buys for STT, stamp duty, GST and price movement.">
            <UInputNumber v-model="settings.cashBufferPct" :min="0" :max="5" :step="0.1" :format-options="{ maximumFractionDigits: 2 }" :step-snapping="false" class="w-full" />
          </UFormField>
        </div>
      </template>
    </UPopover>

    <!-- fixed height: both descriptions take the same space -->
    <p class="ms-auto hidden min-h-12 max-w-xs text-xs text-muted xl:block">
      {{ MODE_HELP[settings.mode] }}
    </p>
  </div>
</template>
