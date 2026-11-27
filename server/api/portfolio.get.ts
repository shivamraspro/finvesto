import type { PortfolioResponse } from '#shared/types'

export default defineEventHandler(async (event): Promise<PortfolioResponse> => {
  const { portfolio, built, availableCash } = await loadLivePortfolio(event)
  const market = marketStatus()
  return {
    portfolioName: portfolio.name,
    items: built.items,
    ignored: built.ignored,
    holdings: built.holdings,
    totalValue: built.totalValue,
    availableCash,
    fetchedAt: new Date().toISOString(),
    market,
    tradingAllowed: market.open || Boolean(useRuntimeConfig(event).allowClosedMarket),
  }
})
