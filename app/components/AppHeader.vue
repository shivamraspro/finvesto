<script setup lang="ts">
const props = defineProps<{
  portfolioName?: string
  fetchedAt?: string
  refreshing?: boolean
}>()
const emit = defineEmits<{ refresh: [] }>()

const { user, clear } = useUserSession()
const { $api } = useNuxtApp()
const route = useRoute()
const live = useLiveState()

const nav = [
  { label: 'Rebalance', to: '/' },
  { label: 'Holdings', to: '/holdings' },
]

const liveTip = computed(() => {
  if (!live.enabled.value) return 'Live prices paused. Click to resume'
  if (live.lastError.value) return `Last update failed: ${live.lastError.value}`
  if (live.idleReason.value) return `${live.idleReason.value}. Live prices resume automatically`
  return 'Prices refresh every 5 seconds. Click to pause'
})

async function logout() {
  if (user.value) clearSavedPrices(user.value.userId)
  await $api('/api/auth/logout', { method: 'POST' }).catch(() => {})
  await clear()
  await navigateTo('/login')
}

const menu = computed(() => [
  [{ type: 'label' as const, label: user.value?.userName ?? '', description: user.value?.userId }],
  [{ label: 'Log out', icon: 'i-lucide-log-out', onSelect: logout }],
])
</script>

<template>
  <header class="sticky top-0 z-30 border-b border-default bg-default/85 backdrop-blur">
    <div class="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
      <NuxtLink to="/" aria-label="finvesto home">
        <AppLogo class="h-7" />
      </NuxtLink>
      <span v-if="props.portfolioName" class="hidden text-sm text-muted lg:inline">/ {{ props.portfolioName }}</span>

      <nav class="ms-2 flex items-center gap-1" aria-label="Pages">
        <UButton
          v-for="n in nav"
          :key="n.to"
          :to="n.to"
          :label="n.label"
          size="sm"
          :color="route.path === n.to ? 'primary' : 'neutral'"
          :variant="route.path === n.to ? 'soft' : 'ghost'"
          :aria-current="route.path === n.to ? 'page' : undefined"
        />
      </nav>

      <div class="ms-auto flex items-center gap-1">
        <UTooltip :text="liveTip">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            :aria-pressed="live.enabled.value"
            :aria-label="live.enabled.value ? 'Pause live prices' : 'Resume live prices'"
            @click="live.setEnabled(!live.enabled.value)"
          >
            <span class="relative flex size-2">
              <span v-if="live.running.value && !live.lastError.value" class="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
              <span
                class="relative inline-flex size-2 rounded-full"
                :class="!live.enabled.value ? 'bg-(--ui-text-dimmed)' : live.lastError.value ? 'bg-warning' : live.running.value ? 'bg-success' : 'bg-(--ui-text-dimmed)'"
              />
            </span>
            <span class="text-xs">{{ !live.enabled.value ? 'Paused' : live.running.value ? 'Live' : 'Live off' }}</span>
          </UButton>
        </UTooltip>
        <span v-if="props.fetchedAt" class="hidden text-xs text-muted sm:inline">{{ formatTimeIST(props.fetchedAt, true) }}</span>
        <UTooltip text="Refresh from Kite">
          <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" size="sm" :loading="props.refreshing" aria-label="Refresh" @click="emit('refresh')" />
        </UTooltip>
        <UColorModeButton size="sm" />
        <UDropdownMenu v-if="user" :items="menu" :content="{ align: 'end' }">
          <UButton color="neutral" variant="ghost" size="sm" trailing-icon="i-lucide-chevron-down" :label="user.userId" />
        </UDropdownMenu>
      </div>
    </div>
  </header>
</template>
