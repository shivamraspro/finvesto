export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  modules: ['@nuxt/ui', 'nuxt-auth-utils'],
  css: ['~/assets/css/main.css'],
  devtools: { enabled: true },

  // Every page is behind a Kite login and shows live, per-user data in IST;
  // client-side rendering avoids SSR cookie forwarding and hydration drift.
  ssr: false,

  app: {
    head: {
      title: 'finvesto',
      htmlAttrs: { lang: 'en-IN' },
      meta: [{ name: 'description', content: 'Rebalance your Zerodha portfolio to target weights.' }],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },

  // Dark by default on every page (login included); the header toggle still switches and remembers.
  colorMode: {
    preference: 'dark',
    fallback: 'dark',
  },

  // Bundle every icon the app uses; never fetch icons from api.iconify.design at runtime.
  icon: {
    clientBundle: { scan: true },
    fallbackToApi: false,
  },

  runtimeConfig: {
    /** NUXT_KITE_API_KEY / NUXT_KITE_API_SECRET — from developers.kite.trade (Personal app). */
    kiteApiKey: '',
    kiteApiSecret: '',
    /** NUXT_KITE_API_ROOT — override api.kite.trade (local mock server for testing). */
    kiteApiRoot: '',
    /** NUXT_PORTFOLIO_PATH — YAML file mapping Kite user IDs to target portfolios. */
    portfolioPath: 'portfolio.yaml',
    /** NUXT_BASKET_ORDER_TYPE — MARKET, or LIMIT priced at LTP ± limitBufferPct. */
    basketOrderType: 'MARKET',
    /** NUXT_LIMIT_BUFFER_PCT — how far through LTP a LIMIT order is priced (percent). */
    limitBufferPct: 0.5,
    /** NUXT_ALLOW_CLOSED_MARKET — testing only: allow sending baskets outside market hours. */
    allowClosedMarket: false,
  },

  nitro: {
    preset: 'node-server',
  },

  typescript: {
    strict: true,
  },
})
