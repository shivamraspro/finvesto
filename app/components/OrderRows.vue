<script setup lang="ts">
import type { OrderRow } from '~/composables/useExecution'

const props = defineProps<{ rows: OrderRow[] }>()

function status(row: OrderRow) {
  const o = row.order
  if (!o) return { label: 'Not sent', class: 'text-dimmed', icon: 'i-lucide-circle-dashed' }
  switch (o.status) {
    case 'COMPLETE':
      return { label: `Filled ${formatQty(o.filledQty)} @ ${formatPrice(o.avgPrice)}`, class: 'text-success', icon: 'i-lucide-circle-check' }
    case 'REJECTED':
      return { label: 'Rejected', class: 'text-error', icon: 'i-lucide-circle-x' }
    case 'CANCELLED':
      return { label: o.filledQty ? `Cancelled · ${formatQty(o.filledQty)} filled` : 'Cancelled', class: 'text-muted', icon: 'i-lucide-circle-slash' }
    default:
      return {
        label: o.filledQty ? `Filled ${formatQty(o.filledQty)}/${formatQty(o.qty)}` : o.status === 'OPEN' ? 'Open' : 'Pending',
        class: 'text-info',
        icon: 'i-lucide-loader-circle',
      }
  }
}
</script>

<template>
  <ul class="divide-y divide-default rounded-md border border-default text-sm">
    <li v-for="row in props.rows" :key="row.planned.symbol" class="flex items-start gap-3 px-3 py-2.5">
      <UBadge
        :color="row.planned.side === 'BUY' ? 'success' : 'error'"
        variant="subtle"
        size="sm"
        class="mt-0.5 w-12 justify-center font-semibold"
        :label="row.planned.side"
      />
      <div class="min-w-0 flex-1">
        <p class="font-medium text-highlighted">
          {{ row.planned.symbol }}
          <span class="font-normal text-muted">× {{ formatQty(row.planned.qty) }}</span>
          <UBadge v-if="row.planned.outside" label="not in portfolio" size="xs" color="neutral" variant="soft" class="ms-1 align-middle" />
        </p>
        <p v-if="row.order?.status === 'REJECTED' && row.order.statusMessage" class="mt-0.5 text-xs text-error">
          {{ row.order.statusMessage }}
        </p>
      </div>
      <div class="text-right">
        <p class="flex items-center justify-end gap-1 text-xs" :class="status(row).class">
          <UIcon :name="status(row).icon" class="size-3.5" :class="{ 'animate-spin': status(row).icon === 'i-lucide-loader-circle' }" />
          {{ status(row).label }}
        </p>
        <p class="mt-0.5 text-[11px] text-muted">
          ≈{{ formatINR(row.planned.qty * row.planned.estPrice) }}
        </p>
      </div>
    </li>
  </ul>
</template>
