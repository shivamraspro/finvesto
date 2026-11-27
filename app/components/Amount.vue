<script setup lang="ts">
/** ₹1,23,456.78 with the decimal point and paise set smaller, as Kite shows its totals. */
const props = withDefaults(defineProps<{ value: number | null | undefined, currency?: boolean }>(), { currency: true })

const fmt = computed(() => new Intl.NumberFormat('en-IN', {
  ...(props.currency ? { style: 'currency', currency: 'INR' } : {}),
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}))

const parts = computed(() => {
  const v = props.value
  if (v == null || !Number.isFinite(v)) return { whole: '—', frac: '' }
  const ps = fmt.value.formatToParts(v)
  const at = ps.findIndex(p => p.type === 'decimal')
  const join = (xs: Intl.NumberFormatPart[]) => xs.map(p => p.value).join('')
  return at < 0 ? { whole: join(ps), frac: '' } : { whole: join(ps.slice(0, at)), frac: join(ps.slice(at)) }
})
</script>

<template>
  <span class="tabular-nums">{{ parts.whole }}<span v-if="parts.frac" class="text-[0.6em]">{{ parts.frac }}</span></span>
</template>
