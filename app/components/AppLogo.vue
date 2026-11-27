<script setup lang="ts">
/**
 * finvesto wordmark: handwritten "finvest" with a pie chart for the "o".
 * `animated` writes the letters in one by one, draws the ring, then drops the slice in.
 * Click replays it. Reduced-motion users get the final frame.
 */
const props = withDefaults(defineProps<{ animated?: boolean }>(), { animated: false })

const W = WORDMARK
const run = ref(0)
function replay() {
  if (props.animated) run.value++
}
</script>

<template>
  <svg
    :key="run"
    :viewBox="W.viewBox"
    role="img"
    aria-label="finvesto"
    class="fv-logo"
    :class="{ 'fv-animated': props.animated }"
    @click="replay"
  >
    <g :transform="`scale(${W.k})`">
      <path v-for="(d, i) in W.letters" :key="i" class="fv-letter" pathLength="1" :style="{ '--i': i }" :d />
      <path class="fv-ring" pathLength="1" :stroke-width="W.stroke" :d="W.ring" />
      <path class="fv-slice" :stroke-width="W.stroke * 0.3" :d="W.wedge" />
    </g>
  </svg>
</template>

<style scoped>
.fv-logo { display: block; width: auto; overflow: visible; }
.fv-letter { fill: var(--ui-text-highlighted); }
.fv-ring { fill: none; stroke: var(--ui-text-highlighted); stroke-linecap: round; }
.fv-slice { fill: var(--ui-primary); stroke: var(--ui-primary); stroke-linejoin: round; }

@media (prefers-reduced-motion: no-preference) {
  .fv-animated { cursor: pointer; }
  .fv-animated .fv-letter {
    stroke: var(--ui-text-highlighted); stroke-width: 1.2; stroke-opacity: 0; fill-opacity: 0;
    stroke-dasharray: 1; stroke-dashoffset: 1;
    animation:
      fv-trace .5s ease-out calc(.3s + var(--i) * .11s) forwards,
      fv-ink .3s ease-out calc(.55s + var(--i) * .11s) forwards;
  }
  /* the o is written last as a ring, then the slice drops into its gap */
  .fv-animated .fv-ring { stroke-dasharray: 1; stroke-dashoffset: 1; stroke-opacity: 0; animation: fv-trace .5s cubic-bezier(.4, 0, .2, 1) 1.07s forwards; }
  .fv-animated .fv-slice { opacity: 0; transform: translate(4px, -4px); animation: fv-settle .45s cubic-bezier(.34, 1.56, .64, 1) 1.5s forwards; }
}

@keyframes fv-trace { from { stroke-opacity: 1; } to { stroke-dashoffset: 0; stroke-opacity: 1; } }
@keyframes fv-ink { to { fill-opacity: 1; stroke-opacity: 0; } }
@keyframes fv-settle { to { opacity: 1; transform: none; } }
</style>
