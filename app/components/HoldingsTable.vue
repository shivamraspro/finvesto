<script setup lang="ts">
import type { PortfolioItem } from '#shared/types'
import type { RebalancePlan } from '#shared/utils/rebalance'
import type { HoldingsSort, SortKey } from '~/utils/holdings-sort'
import type { PinRange } from '~/composables/useRebalance'

const props = defineProps<{
  items: PortfolioItem[]
  plan: RebalancePlan | null
  /** Full rebalance edits: the unedited plan, the user's pins and each row's draggable range. */
  basePlan?: RebalancePlan | null
  pins?: Record<string, number>
  ranges?: Record<string, PinRange>
}>()

const { setPin } = useRebalanceSettings()

const lines = computed(() => new Map(props.plan?.lines.map(l => [l.symbol, l]) ?? []))
// Trade/After stay visible whenever there is a plan, so switching modes doesn't reflow the table.
const showPlan = computed(() => props.plan != null)
/** Edit handles show in full rebalance (which always comes with its unedited base plan). */
const editable = computed(() => Boolean(props.basePlan))

/** What the targets are measured against: holdings plus the cash being added (incl. outside sells). */
const planTotal = computed(() => {
  const p = props.basePlan ?? props.plan
  return p ? p.valueBefore + p.extraCash : props.items.reduce((s, i) => s + i.value, 0)
})
const targetValue = (item: PortfolioItem) => (item.target / 100) * planTotal.value
const unitPct = (item: PortfolioItem) => {
  const price = lines.value.get(item.symbol)?.price ?? props.basePlan?.lines.find(l => l.symbol === item.symbol)?.price ?? item.price ?? 0
  return planTotal.value > 0 ? (price / planTotal.value) * 100 : 0
}

/** Edit handle for a row, or null when the row can't change. */
function adjustFor(item: PortfolioItem) {
  const range = props.ranges?.[item.symbol]
  if (!editable.value || !range) return null
  const pinned = props.pins?.[item.symbol] != null
  const qty = pinned ? props.pins![item.symbol]! : lines.value.get(item.symbol)?.newQty ?? item.qty
  return { ...range, qty, unitPct: unitPct(item), pinned, label: `Shares of ${item.symbol} after rebalancing` }
}

/** One scale for every bullet so bars are comparable across rows. */
const scale = computed(() => {
  const values = props.items.flatMap((i) => {
    const r = props.ranges?.[i.symbol]
    return [i.currentPct, i.target, lines.value.get(i.symbol)?.afterPct ?? 0, r && editable.value ? r.max * unitPct(i) : 0]
  })
  return Math.max(10, ...values) * 1.1
})

const driftClass = (d: number) => (Math.abs(d) >= DRIFT_TOLERANCE ? 'text-warning font-medium' : 'text-muted')

// Sorting: click a header for its natural order, again to reverse, a third time for portfolio order.
const SORT_STORE = 'finvesto:sort'
function loadSort(): HoldingsSort | null {
  try {
    const s = JSON.parse(localStorage.getItem(SORT_STORE) ?? 'null') as HoldingsSort | null
    return s && s.key in SORT_LABELS && (s.dir === 'asc' || s.dir === 'desc') ? s : null
  }
  catch { return null }
}
// Shared with the page so CSV export follows the on-screen order.
const sort = useState<HoldingsSort | null>('holdings-sort', loadSort)
watch(sort, (s) => {
  try { localStorage.setItem(SORT_STORE, JSON.stringify(s)) }
  catch { /* private mode: sorting still works for this visit */ }
})
/** Trade/After sorts only apply while those columns are shown. */
const activeSort = computed(() => (sort.value && PLAN_KEYS.includes(sort.value.key) && !showPlan.value ? null : sort.value))
const sorted = computed(() => sortHoldings(props.items, activeSort.value, lines.value))

function toggle(key: SortKey) {
  sort.value = nextSort(activeSort.value, key)
}
const ariaSort = (key: SortKey) => (activeSort.value?.key !== key ? 'none' : activeSort.value.dir === 'asc' ? 'ascending' : 'descending')
function sortIcon(key: SortKey) {
  if (activeSort.value?.key !== key) return 'i-lucide-chevrons-up-down'
  return activeSort.value.dir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'
}

// Fixed column widths (table-fixed) so changing modes or amounts never reflows the table.
interface Column { key: SortKey, align: 'left' | 'right', width: string, class?: string, hint?: string }
const columns = computed<Column[]>(() => [
  { key: 'name', align: 'left', width: '16%' },
  { key: 'qty', align: 'right', width: '7%' },
  { key: 'price', align: 'right', width: '10%' },
  { key: 'value', align: 'right', width: '15%', hint: 'now %' },
  { key: 'allocation', align: 'right', width: '25%', hint: 'target ₹ · %' },
  { key: 'drift', align: 'right', width: '8%' },
  ...(showPlan.value
    ? [{ key: 'trade', align: 'right', width: '11%', class: 'border-l border-default' }, { key: 'after', align: 'right', width: '8%' }] as Column[]
    : []),
])

// Phone: a select plus a direction button instead of header clicks.
const mobileSortItems = computed(() => [
  { label: 'Portfolio order', value: 'none' },
  ...columns.value.map(c => ({ label: c.key === 'allocation' ? 'Target %' : SORT_LABELS[c.key], value: c.key })),
])
const mobileKey = computed({
  get: () => activeSort.value?.key ?? 'none',
  set: (v: SortKey | 'none') => { sort.value = v === 'none' ? null : { key: v, dir: firstDir(v) } },
})
function flipDir() {
  if (activeSort.value) sort.value = { ...activeSort.value, dir: activeSort.value.dir === 'asc' ? 'desc' : 'asc' }
}
</script>

<template>
  <!-- Desktop / tablet -->
  <div class="hidden overflow-x-auto md:block">
    <table class="w-full min-w-[60rem] table-fixed text-sm">
      <thead>
        <tr class="border-b border-default text-xs text-muted [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
          <th
            v-for="col in columns"
            :key="col.key"
            :class="[col.class, col.align === 'right' ? 'text-right' : 'text-left']"
            :style="{ width: col.width }"
            :aria-sort="ariaSort(col.key)"
          >
            <button
              type="button"
              class="group inline-flex items-center gap-1 rounded hover:text-highlighted focus-visible:outline-2 focus-visible:outline-primary"
              :class="[col.align === 'right' && 'flex-row-reverse', activeSort?.key === col.key && 'text-highlighted']"
              :title="`Sort by ${SORT_LABELS[col.key].toLowerCase()}`"
              @click="toggle(col.key)"
            >
              <span>{{ SORT_LABELS[col.key] }} <span v-if="col.hint" class="font-normal text-dimmed">{{ col.hint }}</span></span>
              <UIcon
                :name="sortIcon(col.key)"
                class="size-3.5 shrink-0"
                :class="activeSort?.key === col.key ? 'text-primary' : 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60'"
              />
            </button>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default">
        <tr v-for="item in sorted" :key="item.symbol" class="align-middle hover:bg-elevated/40 [&>td]:px-4 [&>td]:py-3">
          <td>
            <div class="font-medium text-highlighted">
              {{ item.name }}
            </div>
            <div class="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
              {{ item.symbol }}
              <UBadge v-if="item.qty === 0" label="not held" size="xs" color="neutral" variant="soft" />
            </div>
          </td>
          <td class="text-right">
            {{ formatQty(item.qty) }}
          </td>
          <td class="text-right">
            <PriceCell :item="item" />
          </td>
          <td class="text-right whitespace-nowrap">
            {{ formatINR(item.value) }}
            <span class="inline-block w-12 text-xs text-muted">{{ formatPct(item.currentPct) }}</span>
          </td>
          <td class="text-right">
            <div class="flex items-center justify-end gap-3">
              <AllocationBullet
                :current="item.currentPct"
                :target="item.target"
                :after="showPlan ? lines.get(item.symbol)?.afterPct : null"
                :scale="scale"
                :adjust="adjustFor(item)"
                @adjust="setPin(item.symbol, $event)"
              />
              <span class="w-32 shrink-0 text-right text-xs whitespace-nowrap">
                <span class="text-highlighted">{{ formatINR(targetValue(item)) }}</span>
                <span class="text-muted"> · {{ formatPct(item.target, { digits: item.target % 1 ? 1 : 0 }) }}</span>
              </span>
            </div>
          </td>
          <td class="text-right" :class="driftClass(item.driftPct)">
            {{ formatPct(item.driftPct, { signed: true }) }}
          </td>
          <template v-if="showPlan">
            <td class="border-l border-default text-right">
              <div class="flex items-center justify-end gap-1">
                <UTooltip v-if="props.pins?.[item.symbol] != null" text="Set by you. Click to go back to the planned trade">
                  <UButton icon="i-lucide-pin-off" size="xs" color="primary" variant="ghost" :aria-label="`Reset ${item.symbol} to the planned trade`" @click="setPin(item.symbol, null)" />
                </UTooltip>
                <TradeChip :line="lines.get(item.symbol)" />
              </div>
            </td>
            <td class="text-right text-highlighted">
              {{ formatPct(lines.get(item.symbol)?.afterPct) }}
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>

  <!-- Mobile -->
  <div class="flex items-center gap-2 border-b border-default px-4 py-2 md:hidden">
    <span class="text-xs text-muted">Sort by</span>
    <USelect v-model="mobileKey" :items="mobileSortItems" size="xs" class="min-w-36" />
    <UButton
      v-if="activeSort"
      size="xs"
      color="neutral"
      variant="ghost"
      :icon="activeSort.dir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'"
      :aria-label="activeSort.dir === 'asc' ? 'Ascending, switch to descending' : 'Descending, switch to ascending'"
      @click="flipDir"
    />
  </div>
  <ul class="divide-y divide-default md:hidden">
    <li v-for="item in sorted" :key="item.symbol" class="space-y-2 p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="truncate font-medium text-highlighted">
            {{ item.name }}
          </p>
          <p class="text-xs text-muted">
            {{ item.symbol }} · {{ formatQty(item.qty) }} sh
          </p>
        </div>
        <div class="text-right">
          <p class="font-medium text-highlighted">
            {{ formatINR(item.value) }}
          </p>
          <PriceCell :item="item" class="text-xs" />
        </div>
      </div>
      <AllocationBullet
        :current="item.currentPct"
        :target="item.target"
        :after="showPlan ? lines.get(item.symbol)?.afterPct : null"
        :scale="scale"
        :adjust="adjustFor(item)"
        @adjust="setPin(item.symbol, $event)"
      />
      <div class="flex items-center justify-between gap-2 text-xs">
        <span>
          <span class="text-highlighted">{{ formatPct(item.currentPct) }}</span>
          <span class="text-muted"> now · target {{ formatINR(targetValue(item)) }} ({{ formatPct(item.target, { digits: item.target % 1 ? 1 : 0 }) }}) · </span>
          <span :class="driftClass(item.driftPct)">{{ formatPct(item.driftPct, { signed: true }) }} pp</span>
        </span>
        <div v-if="showPlan" class="flex items-center gap-1">
          <UButton v-if="props.pins?.[item.symbol] != null" icon="i-lucide-pin-off" size="xs" color="primary" variant="ghost" :aria-label="`Reset ${item.symbol} to the planned trade`" @click="setPin(item.symbol, null)" />
          <TradeChip :line="lines.get(item.symbol)" />
        </div>
      </div>
    </li>
  </ul>
</template>
