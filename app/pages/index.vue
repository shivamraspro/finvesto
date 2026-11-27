<script setup lang="ts">
import type { PortfolioResponse } from '#shared/types'
import type { HoldingsSort } from '~/utils/holdings-sort'

const route = useRoute()
const router = useRouter()
const { $api } = useNuxtApp()

const { data, status, error, refresh } = await useAsyncData('portfolio', () => $api<PortfolioResponse>('/api/portfolio'))
const { result, settings, priceOverrides } = useRebalancePlan(data)
const execution = useExecution()

const refreshing = computed(() => status.value === 'pending')
const activeRun = computed(() => Boolean(execution.run.value && execution.run.value.stage !== 'done'))

function startRun() {
  const plan = result.value.plan
  if (!data.value || !plan) return
  execution.start(data.value, plan, result.value.outside, settings.value, priceOverrides.value, result.value.pins)
}

// CSV of the current view: rows in on-screen order, picked outside sells, planner inputs and totals.
const sort = useState<HoldingsSort | null>('holdings-sort', () => null)
function exportCsv() {
  const p = data.value
  if (!p) return
  const plan = result.value.plan
  const s = sort.value && PLAN_KEYS.includes(sort.value.key) && !plan?.tradeCount ? null : sort.value
  const lines = new Map(plan?.lines.map(l => [l.symbol, l]) ?? [])
  const csv = buildRebalanceCsv({
    portfolio: p,
    items: sortHoldings(p.items, s, lines),
    plan,
    outside: result.value.outside,
    settings: settings.value,
    planningPrice: i => planningPrice(i, priceOverrides.value),
    sortLabel: s ? `${SORT_LABELS[s.key]} (${s.dir === 'asc' ? 'ascending' : 'descending'})` : 'Portfolio order',
    pins: result.value.pins,
  })
  const stamp = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date()).replace(/[: ]/g, '-')
  downloadText(`finvesto-${p.portfolioName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${stamp}.csv`, csv)
}

onMounted(async () => {
  await execution.resume(route.query)
  if (Object.keys(route.query).length) await router.replace({ query: {} })
})
</script>

<template>
  <div class="min-h-dvh bg-default">
    <AppHeader :portfolio-name="data?.portfolioName" :fetched-at="data?.fetchedAt" :refreshing="refreshing" @refresh="refresh()" />

    <main class="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="Could not load your portfolio"
        :description="errorMessage(error)"
        :actions="[{ label: 'Try again', color: 'neutral', variant: 'outline', onClick: () => refresh() }]"
        :ui="{ description: 'whitespace-pre-wrap' }"
      />

      <template v-if="data">
        <SummaryStats :portfolio="data" />

        <section class="overflow-hidden rounded-lg border border-default bg-default">
          <RebalanceBar :available-cash="data.availableCash" />

          <UAlert
            v-if="result.missingPrices.length"
            color="warning"
            variant="soft"
            icon="i-lucide-circle-dollar-sign"
            class="rounded-none"
            :title="`Set a price for ${result.missingPrices.join(', ')} to plan a rebalance`"
            description="Kite's free API has no quote for stocks you don't hold, and today's instrument list had none. Click “Set price” in the table."
          />
          <UAlert
            v-else-if="result.error"
            color="error"
            variant="soft"
            class="rounded-none"
            :title="result.error"
          />

          <HoldingsTable :items="data.items" :plan="result.plan" :base-plan="result.basePlan" :pins="result.pins" :ranges="result.ranges" />
          <IgnoredHoldings :ignored="data.ignored" :outside="result.outside" :locked="activeRun" />
          <PlanFooter :plan="result.plan" :outside="result.outside" :active-run="activeRun" @execute="startRun" @resume="execution.open.value = true" @export="exportCsv" />
        </section>

        <p v-if="data.totalValue === 0" class="text-center text-sm text-muted">
          You don't hold any of these stocks yet. Add money above to plan your first buys.
        </p>
      </template>

      <div v-else-if="!error" class="space-y-6">
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <USkeleton v-for="i in 4" :key="i" class="h-24" />
        </div>
        <USkeleton class="h-96" />
      </div>
    </main>

    <ExecuteDrawer
      :trading-allowed="data?.tradingAllowed ?? false"
      :market-label="data?.market.label ?? ''"
      @finished="refresh()"
    />
  </div>
</template>
