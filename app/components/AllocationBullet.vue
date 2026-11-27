<script setup lang="ts">
/**
 * Bullet bar: filled bar = current %, tick = target %, ghost bar = % after the plan.
 * With `adjust` (full rebalance), a handle on the bar sets the shares held after
 * rebalancing, one share per step, between `adjust.min` and `adjust.max`.
 */
const props = defineProps<{
  current: number
  target: number
  after?: number | null
  /** Percentage that maps to the full width, shared by all rows. */
  scale: number
  adjust?: {
    min: number
    max: number
    /** Shares after rebalancing, as planned now. */
    qty: number
    /** Portfolio % that one share represents. */
    unitPct: number
    /** Set by the user (vs planned automatically). */
    pinned: boolean
    label: string
  } | null
}>()
const emit = defineEmits<{ adjust: [qty: number] }>()

const pct = (v: number) => Math.min(100, Math.max(0, (v / props.scale) * 100))
const pos = (v: number) => `${pct(v)}%`
const off = computed(() => Math.abs(props.current - props.target) >= DRIFT_TOLERANCE)

/** The range input spans exactly the draggable shares; 6px either side lets the 12px thumb centre on the ends. */
const rangeStyle = computed(() => {
  const a = props.adjust!
  const from = pct(a.min * a.unitPct)
  const to = pct(a.max * a.unitPct)
  return { left: `calc(${from}% - 6px)`, width: `calc(${to - from}% + 12px)` }
})
const after = computed(() => (props.adjust ? props.adjust.qty * props.adjust.unitPct : props.after))
</script>

<template>
  <div class="relative h-2.5 w-full min-w-24 rounded-full bg-elevated" :role="props.adjust ? undefined : 'img'" :aria-label="props.adjust ? undefined : `${formatPct(props.current)} now, target ${formatPct(props.target)}`">
    <div
      v-if="after != null"
      class="absolute inset-y-0 left-0 rounded-full border border-dashed border-primary/60"
      :style="{ width: pos(after) }"
    />
    <div
      class="absolute inset-y-0 left-0 rounded-full"
      :class="off ? 'bg-warning' : 'bg-primary'"
      :style="{ width: pos(props.current) }"
    />
    <div class="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded bg-inverted" :style="{ left: pos(props.target) }" />
    <template v-if="props.adjust">
      <!-- the stretch the handle can travel -->
      <div
        class="pointer-events-none absolute -bottom-1.5 h-0.5 rounded bg-primary/30"
        :style="{ left: pos(props.adjust.min * props.adjust.unitPct), width: `${pct(props.adjust.max * props.adjust.unitPct) - pct(props.adjust.min * props.adjust.unitPct)}%` }"
      />
      <input
        type="range"
        class="fv-range absolute -top-1 h-[18px]"
        :class="{ 'fv-pinned': props.adjust.pinned }"
        :style="rangeStyle"
        :min="props.adjust.min"
        :max="props.adjust.max"
        step="1"
        :value="props.adjust.qty"
        :aria-label="props.adjust.label"
        :aria-valuetext="`${formatQty(props.adjust.qty)} shares after, ${formatPct(after ?? 0)}`"
        @input="emit('adjust', Number(($event.target as HTMLInputElement).value))"
      >
    </template>
  </div>
</template>

<style scoped>
.fv-range { appearance: none; -webkit-appearance: none; background: transparent; margin: 0; cursor: ew-resize; }
.fv-range::-webkit-slider-runnable-track { height: 100%; background: transparent; }
.fv-range::-moz-range-track { height: 100%; background: transparent; }
.fv-range::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none;
  width: 12px; height: 12px; margin-top: 3px; border-radius: 9999px;
  background: var(--ui-bg); border: 2px solid var(--ui-primary);
  box-shadow: 0 1px 2px rgb(0 0 0 / .25);
}
.fv-range::-moz-range-thumb {
  width: 8px; height: 8px; border-radius: 9999px;
  background: var(--ui-bg); border: 2px solid var(--ui-primary);
  box-shadow: 0 1px 2px rgb(0 0 0 / .25);
}
.fv-pinned::-webkit-slider-thumb { background: var(--ui-primary); }
.fv-pinned::-moz-range-thumb { background: var(--ui-primary); }
.fv-range:focus-visible { outline: none; }
.fv-range:focus-visible::-webkit-slider-thumb { outline: 2px solid var(--ui-primary); outline-offset: 2px; }
.fv-range:focus-visible::-moz-range-thumb { outline: 2px solid var(--ui-primary); outline-offset: 2px; }
</style>
