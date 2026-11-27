<script setup lang="ts">
const props = defineProps<{
  portfolioName?: string
  fetchedAt?: string
  refreshing?: boolean
}>()
const emit = defineEmits<{ refresh: [] }>()

const { user, clear } = useUserSession()
const { $api } = useNuxtApp()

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
      <AppLogo class="h-7" />
      <span v-if="props.portfolioName" class="hidden text-sm text-muted sm:inline">/ {{ props.portfolioName }}</span>

      <div class="ms-auto flex items-center gap-1">
        <span v-if="props.fetchedAt" class="hidden text-xs text-muted sm:inline">Refreshed {{ formatTimeIST(props.fetchedAt) }}</span>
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
