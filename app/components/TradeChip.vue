<script setup lang="ts">
import type { RebalanceLine } from '#shared/utils/rebalance'

const props = defineProps<{ line?: RebalanceLine | null }>()
</script>

<template>
  <div v-if="props.line?.side" class="flex flex-col items-end leading-tight">
    <UBadge
      :color="props.line.side === 'BUY' ? 'success' : 'error'"
      variant="subtle"
      size="sm"
      class="font-semibold tabular-nums"
      :label="`${props.line.side} ${formatQty(Math.abs(props.line.delta))}`"
    />
    <span class="mt-0.5 text-[11px] text-muted">≈{{ formatINR(props.line.amount) }}</span>
  </div>
  <span v-else class="text-dimmed">—</span>
</template>
