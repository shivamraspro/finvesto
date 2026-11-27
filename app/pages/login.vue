<script setup lang="ts">
const route = useRoute()

const messages: Record<string, { title: string, description?: string, color: 'warning' | 'error' | 'info' }> = {
  expired: { title: 'Your Kite session ended', description: 'Kite resets every session daily at 6:00 AM IST. Log in again to continue.', color: 'info' },
  cancelled: { title: 'Login was cancelled', color: 'warning' },
  state: { title: 'Login could not be verified', description: 'The login link expired or was opened in another browser. Please try again.', color: 'warning' },
  exchange: { title: 'Kite did not accept the login', description: 'The request token may have expired. Please try again.', color: 'error' },
  not_allowed: { title: 'This Kite account is not set up', description: 'Ask the person running finvesto to add your Kite user ID to the portfolio config.', color: 'error' },
}

const message = computed(() => {
  const key = typeof route.query.error === 'string' ? route.query.error : null
  const m = key ? messages[key] : null
  if (!m) return null
  const user = typeof route.query.user === 'string' ? route.query.user : null
  return key === 'not_allowed' && user ? { ...m, title: `${user} is not set up in finvesto` } : m
})
</script>

<template>
  <div class="grid min-h-dvh place-items-center bg-default p-6">
    <div class="w-full max-w-sm space-y-8">
      <AppLogo class="h-12" animated />

      <div class="space-y-2">
        <h1 class="text-2xl font-semibold tracking-tight text-highlighted">
          Keep your portfolio on target
        </h1>
        <p class="text-sm text-muted">
          See your Zerodha holdings against your target weights, plan a rebalance in whole shares, and send the orders to Kite to confirm.
        </p>
      </div>

      <UAlert v-if="message" :color="message.color" variant="subtle" :title="message.title" :description="message.description" />

      <UButton to="/api/auth/login" external block size="lg" label="Continue with Kite" trailing-icon="i-lucide-arrow-right" />

      <p class="text-xs leading-relaxed text-muted">
        finvesto reads your holdings live from Kite and stores nothing. Orders are only placed after you confirm them on Kite's own screen.
      </p>
    </div>
  </div>
</template>
