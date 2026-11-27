<script setup lang="ts">
const props = defineProps<{ tradingAllowed: boolean, marketLabel: string }>()
const emit = defineEmits<{ finished: [] }>()

const { user } = useUserSession()
const {
  run, open, busy, notice, proceeds,
  rowsFor, remaining, hasPending, sendBasket, computeBuys, finish, discard, refreshOrders,
} = useExecution()

const sellRows = computed(() => rowsFor('sell'))
const buyRows = computed(() => rowsFor('buy'))
const sellsLeft = computed(() => remaining('sell'))
const buysLeft = computed(() => remaining('buy'))
const sellPending = computed(() => hasPending('sell'))
const buyPending = computed(() => hasPending('buy'))

const estimate = (list: { qty: number, estPrice: number }[]) => list.slice(0, BASKET_LIMIT).reduce((s, o) => s + o.qty * o.estPrice, 0)
const basketLabel = (verb: string, left: number, total: number) => {
  const n = Math.min(left, BASKET_LIMIT)
  const scope = left < total ? `${n} remaining` : left > BASKET_LIMIT ? `first ${n}` : `${n}`
  return `Open ${scope} ${verb}${n === 1 ? '' : 's'} in Kite`
}

const steps = computed(() => {
  const stage = run.value?.stage
  const idx = stage === 'sell' ? 0 : stage === 'buy' ? 1 : 2
  return ['Sell', 'Buy', 'Done'].map((label, i) => ({ label, state: i < idx ? 'done' : i === idx ? 'current' : 'todo' }))
})

const completed = computed(() => [...sellRows.value, ...buyRows.value].filter(r => r.order?.status === 'COMPLETE').length)
const failed = computed(() => [...sellRows.value, ...buyRows.value].filter(r => r.order && ['REJECTED', 'CANCELLED'].includes(r.order.status)).length)

// Discard needs a second click so a stray tap doesn't lose an in-flight run.
const armed = ref(false)
let disarm: ReturnType<typeof setTimeout> | undefined
function onDiscard() {
  if (run.value?.stage === 'done' || armed.value) {
    discard()
    emit('finished')
    armed.value = false
    return
  }
  armed.value = true
  clearTimeout(disarm)
  disarm = setTimeout(() => (armed.value = false), 4000)
}

watch(() => run.value?.stage, (stage, prev) => {
  if (stage === 'done' && prev && prev !== 'done') emit('finished')
})
</script>

<template>
  <USlideover v-model:open="open" :ui="{ content: 'sm:max-w-xl' }">
    <template #title>
      Rebalance run <span class="font-mono text-sm font-normal text-muted">{{ run?.runId }}</span>
    </template>
    <template #description>
      <span v-if="run?.foreign">Started on another device. Showing its orders from Kite.</span>
      <span v-else-if="run">
        {{ run.mode === 'full' ? (run.pins ? 'Full rebalance, edited' : 'Full rebalance') : 'Buy only' }} · adding {{ formatINR(run.extraCash) }} · started {{ formatTimeIST(run.createdAt) }}
      </span>
    </template>

    <template #body>
      <div v-if="run" class="space-y-6">
        <UAlert
          v-if="notice"
          :color="notice.color"
          variant="subtle"
          :title="notice.title"
          :description="notice.description"
          close
          @update:open="notice = null"
        />

        <ol v-if="!run.foreign" class="flex items-center gap-2 text-xs">
          <li v-for="(s, i) in steps" :key="s.label" class="flex items-center gap-2">
            <span
              class="grid size-5 place-items-center rounded-full font-semibold"
              :class="{
                'bg-primary text-inverted': s.state === 'current',
                'bg-success/15 text-success': s.state === 'done',
                'bg-elevated text-muted': s.state === 'todo',
              }"
            >
              <UIcon v-if="s.state === 'done'" name="i-lucide-check" class="size-3" />
              <template v-else>{{ i + 1 }}</template>
            </span>
            <span :class="s.state === 'current' ? 'font-medium text-highlighted' : 'text-muted'">{{ s.label }}</span>
            <span v-if="i < steps.length - 1" class="h-px w-8 bg-border" />
          </li>
        </ol>

        <UAlert
          v-if="run.stage !== 'done' && !run.foreign"
          color="neutral"
          variant="soft"
          icon="i-lucide-user-round-check"
          :description="`Kite places basket orders in the account logged in on kite.zerodha.com in this browser. Make sure it's ${user?.userId}.`"
        />
        <UAlert
          v-if="run.stage !== 'done' && !props.tradingAllowed"
          color="warning"
          variant="subtle"
          icon="i-lucide-clock"
          title="Market closed"
          :description="`${props.marketLabel}. Orders can be sent during market hours.`"
        />

        <!-- Step 1: sells -->
        <section v-if="sellRows.length" class="space-y-3">
          <h3 class="text-sm font-semibold text-highlighted">
            Step 1 · Sell
          </h3>
          <OrderRows :rows="sellRows" />
          <template v-if="run.stage === 'sell'">
            <div v-if="sellPending" class="flex items-center justify-between gap-3 text-sm text-muted">
              <span class="flex items-center gap-2"><UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Waiting for Kite to execute…</span>
              <UButton label="Refresh" icon="i-lucide-refresh-cw" color="neutral" variant="ghost" size="xs" @click="refreshOrders" />
            </div>
            <div v-else class="flex flex-wrap items-center gap-2">
              <UButton
                v-if="sellsLeft.length"
                :label="basketLabel('sell', sellsLeft.length, run.sells.length)"
                trailing-icon="i-lucide-external-link"
                :disabled="!props.tradingAllowed"
                :loading="busy"
                @click="sendBasket('sell')"
              />
              <span v-if="sellsLeft.length" class="text-xs text-muted">≈{{ formatINR(estimate(sellsLeft)) }}</span>
              <UButton
                :label="!sellsLeft.length ? 'Continue: calculate buys' : sellsLeft.length < run.sells.length ? 'Continue without the rest' : 'Skip sells'"
                :color="sellsLeft.length ? 'neutral' : 'primary'"
                :variant="sellsLeft.length ? 'ghost' : 'solid'"
                trailing-icon="i-lucide-arrow-right"
                :loading="busy && !sellsLeft.length"
                class="ms-auto"
                @click="computeBuys"
              />
            </div>
            <p v-if="proceeds > 0" class="text-sm text-muted">
              Sale proceeds so far: <span class="font-medium text-highlighted">{{ formatINR(proceeds) }}</span>
            </p>
          </template>
        </section>

        <!-- Step 2: buys -->
        <section v-if="run.stage !== 'sell' && run.buys" class="space-y-3">
          <h3 class="text-sm font-semibold text-highlighted">
            Step 2 · Buy
          </h3>
          <dl v-if="run.budget && !run.foreign" class="grid grid-cols-2 gap-y-1 rounded-md bg-elevated/50 p-3 text-sm">
            <dt class="text-muted">
              Money added
            </dt>
            <dd class="text-right">
              {{ formatINR(run.budget.extraCash) }}
            </dd>
            <template v-if="run.sells.length">
              <dt class="text-muted">
                Sale proceeds
              </dt>
              <dd class="text-right">
                {{ formatINR(run.budget.proceeds) }}
              </dd>
            </template>
            <dt class="text-muted">
              Cash in Kite now
            </dt>
            <dd class="text-right">
              {{ formatINR(run.budget.cashInKite) }}
            </dd>
            <dt class="border-t border-default pt-1 font-medium text-highlighted">
              Budget for buys
            </dt>
            <dd class="border-t border-default pt-1 text-right font-medium text-highlighted">
              {{ formatINR(run.budget.budget) }}
            </dd>
          </dl>
          <p
            v-if="run.budget && run.budget.cashInKite != null && run.budget.cashInKite < run.budget.extraCash + run.budget.proceeds"
            class="text-xs text-warning"
          >
            Capped at the cash available in Kite. Add funds in Kite to invest the full amount.
          </p>

          <OrderRows v-if="buyRows.length" :rows="buyRows" />
          <p v-else class="text-sm text-muted">
            Nothing to buy with this budget.
          </p>

          <template v-if="run.stage === 'buy'">
            <div v-if="buyPending" class="flex items-center justify-between gap-3 text-sm text-muted">
              <span class="flex items-center gap-2"><UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Waiting for Kite to execute…</span>
              <UButton label="Refresh" icon="i-lucide-refresh-cw" color="neutral" variant="ghost" size="xs" @click="refreshOrders" />
            </div>
            <div v-else class="flex flex-wrap items-center gap-2">
              <UButton
                v-if="buysLeft.length"
                :label="basketLabel('buy', buysLeft.length, run.buys.length)"
                trailing-icon="i-lucide-external-link"
                :disabled="!props.tradingAllowed"
                :loading="busy"
                @click="sendBasket('buy')"
              />
              <span v-if="buysLeft.length" class="text-xs text-muted">≈{{ formatINR(estimate(buysLeft)) }}</span>
              <UButton
                :label="buysLeft.length ? 'Finish without the rest' : 'Finish'"
                color="neutral"
                :variant="buysLeft.length ? 'ghost' : 'solid'"
                class="ms-auto"
                @click="finish"
              />
            </div>
          </template>
        </section>

        <!-- Done -->
        <section v-if="run.stage === 'done'" class="space-y-2 rounded-md border border-default p-4">
          <p class="flex items-center gap-2 font-medium text-highlighted">
            <UIcon name="i-lucide-flag" class="size-4 text-primary" /> Run complete
          </p>
          <p class="text-sm text-muted">
            {{ completed }} order{{ completed === 1 ? '' : 's' }} filled<template v-if="failed">, {{ failed }} rejected or cancelled</template>.
            Holdings in finvesto update as Kite settles them.
          </p>
        </section>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <UButton
          :label="run?.stage === 'done' ? 'Close run' : armed ? 'Click again to discard' : 'Discard run'"
          :color="armed ? 'error' : 'neutral'"
          variant="ghost"
          @click="onDiscard"
        />
        <UButton
          label="Orders in Kite"
          to="https://kite.zerodha.com/orders"
          target="_blank"
          trailing-icon="i-lucide-external-link"
          color="neutral"
          variant="outline"
        />
      </div>
    </template>
  </USlideover>
</template>
