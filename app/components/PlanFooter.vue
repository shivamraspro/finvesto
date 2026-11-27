<script setup lang="ts">
import type { RebalancePlan } from '#shared/utils/rebalance'
import type { OutsideSellPlan } from '#shared/utils/outside-sells'

const props = defineProps<{
  plan: RebalancePlan | null
  /** Outside holdings being sold; the plan counts their proceeds as extra cash. */
  outside: OutsideSellPlan
  activeRun: boolean
}>()

const { settings, customPins } = useRebalanceSettings()
const editCount = computed(() => (settings.value.mode === 'full' ? Object.keys(customPins.value).length : 0))

const tradeCount = computed(() => (props.plan?.tradeCount ?? 0) + props.outside.orders.length)
const sells = computed(() => (props.plan?.sells ?? 0) + props.outside.gross)
const fromYou = computed(() => Math.max(0, (props.plan?.extraCash ?? 0) - props.outside.net))
const emit = defineEmits<{ execute: [], resume: [], export: [] }>()
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-4 border-t border-default bg-elevated/30 p-4">
    <!-- min height = the figures row, so swapping figures for a message never changes the footer -->
    <div class="flex min-h-11 items-center">
    <dl v-if="props.plan && tradeCount" class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <div>
        <dt class="text-xs text-muted">
          Sells
        </dt>
        <dd class="font-medium text-highlighted">
          {{ formatINR(sells) }}
          <span v-if="props.outside.orders.length" class="text-xs font-normal text-muted">incl. {{ formatINR(props.outside.gross) }} outside</span>
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          Buys
        </dt>
        <dd class="font-medium text-highlighted">
          {{ formatINR(props.plan.buys) }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          From you
        </dt>
        <dd class="font-medium text-highlighted">
          {{ formatINR(fromYou) }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          Left over
        </dt>
        <dd class="font-medium text-highlighted">
          {{ formatINR(props.plan.leftover) }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          Largest drift
        </dt>
        <dd class="font-medium text-highlighted">
          {{ formatPct(props.plan.driftBefore) }} <span class="text-muted">→</span> {{ formatPct(props.plan.driftAfter) }}
        </dd>
      </div>
    </dl>
    <p v-else-if="props.plan" class="text-sm text-muted">
      {{ settings.mode === 'buy-only' && !settings.extraCash && !props.outside.orders.length
        ? 'Buy only invests money you add. Add some above to plan buys.'
        : 'No trades needed with these settings.' }}
    </p>
    </div>

    <div class="flex items-center gap-2">
    <UButton
      v-if="editCount && !props.activeRun"
      :label="`Undo ${editCount} edit${editCount === 1 ? '' : 's'}`"
      icon="i-lucide-rotate-ccw"
      color="neutral"
      variant="ghost"
      @click="customPins = {}"
    />
    <UButton
      label="Export CSV"
      icon="i-lucide-download"
      color="neutral"
      variant="outline"
      @click="emit('export')"
    />
    <UButton
      v-if="props.activeRun"
      label="Resume run"
      icon="i-lucide-play"
      color="neutral"
      variant="outline"
      @click="emit('resume')"
    />
    <UButton
      v-else
      label="Review & execute"
      trailing-icon="i-lucide-arrow-right"
      :disabled="!props.plan || !tradeCount"
      @click="emit('execute')"
    />
    </div>
  </div>
</template>
