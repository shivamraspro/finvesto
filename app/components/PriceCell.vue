<script setup lang="ts">
import type { PortfolioItem } from '#shared/types'

/** Price with its source; stocks without a live price can be given a manual one. */
const props = defineProps<{ item: PortfolioItem }>()
const { priceOverrides, setPriceOverride } = useRebalanceSettings()

const override = computed(() => (props.item.priceSource === 'live' ? undefined : priceOverrides.value[props.item.symbol]))
const shown = computed(() => override.value ?? props.item.price)
const editable = computed(() => props.item.priceSource !== 'live')
const draft = ref<number | undefined>(undefined)
const open = ref(false)

watch(open, (isOpen) => {
  if (isOpen) draft.value = shown.value ?? undefined
})

function apply() {
  if (draft.value && draft.value > 0) setPriceOverride(props.item.symbol, draft.value)
  open.value = false
}

function reset() {
  setPriceOverride(props.item.symbol, null)
  open.value = false
}
</script>

<template>
  <div class="flex flex-col items-end leading-tight">
    <span v-if="!editable" class="text-default">{{ formatPrice(shown) }}</span>
    <UPopover v-else v-model:open="open" :content="{ align: 'end' }">
      <button
        type="button"
        class="rounded px-1 -mx-1 underline decoration-dotted underline-offset-4 hover:bg-elevated"
        :class="shown ? 'text-default decoration-(--ui-text-dimmed)' : 'font-medium text-warning decoration-warning'"
      >
        {{ shown ? formatPrice(shown) : 'Set price' }}
      </button>
      <template #content>
        <form class="w-60 space-y-3 p-3" @submit.prevent="apply">
          <div>
            <p class="font-medium text-highlighted">
              {{ props.item.symbol }} <span class="text-xs font-normal text-muted">{{ props.item.exchange }}</span>
            </p>
            <p class="truncate text-xs text-muted">
              {{ props.item.name }}
            </p>
          </div>
          <p class="text-xs text-muted">
            Kite's free API has no live quote for stocks you don't hold. Enter today's price to plan with it; it's kept until your Kite session ends. The order itself executes at market.
          </p>
          <UInputNumber v-model="draft" :min="0.01" :step="0.05" :step-snapping="false" :format-options="{ minimumFractionDigits: 2, maximumFractionDigits: 2 }" locale="en-IN" autofocus class="w-full" />
          <div class="flex justify-end gap-2">
            <UButton v-if="override" label="Reset" color="neutral" variant="ghost" size="xs" @click="reset" />
            <UButton type="submit" label="Use price" size="xs" />
          </div>
        </form>
      </template>
    </UPopover>
    <span v-if="override" class="text-[11px] text-primary">manual</span>
    <span v-else-if="props.item.priceSource === 'prev_close'" class="text-[11px] text-muted">prev close</span>
  </div>
</template>
