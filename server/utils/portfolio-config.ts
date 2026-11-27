import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import { z } from 'zod'

const holdingSchema = z.object({
  name: z.string().trim().min(1),
  symbol: z.string().trim().min(1).transform(s => s.toUpperCase()),
  exchange: z.enum(['NSE', 'BSE']).default('NSE'),
  target: z.number().positive(),
  isin: z.string().trim().toUpperCase().regex(/^IN[A-Z0-9]{10}$/, 'must be a 12-character Indian ISIN').optional(),
})

const portfolioSchema = z
  .object({
    name: z.string().trim().min(1).default('Portfolio'),
    holdings: z.array(holdingSchema).min(1),
  })
  .superRefine((portfolio, ctx) => {
    const total = portfolio.holdings.reduce((s, h) => s + h.target, 0)
    if (Math.abs(total - 100) > 0.01) {
      ctx.addIssue({ code: 'custom', path: ['holdings'], message: `targets add up to ${+total.toFixed(4)}, expected 100` })
    }
    const seen = new Set<string>()
    for (const h of portfolio.holdings) {
      if (seen.has(h.symbol)) ctx.addIssue({ code: 'custom', path: ['holdings'], message: `${h.symbol} is listed more than once` })
      seen.add(h.symbol)
    }
  })

const configSchema = z.record(z.string().regex(/^[A-Za-z0-9]{4,10}$/, 'keys must be Kite user IDs'), portfolioSchema)

export type PortfolioConfig = z.infer<typeof configSchema>
export type UserPortfolio = z.infer<typeof portfolioSchema>
export type PortfolioHoldingConfig = z.infer<typeof holdingSchema>

let cache: { path: string, mtimeMs: number, config: PortfolioConfig } | null = null

function configError(message: string) {
  return createError({ statusCode: 500, statusMessage: 'Portfolio config error', message, data: { code: 'config_invalid' } })
}

/** Loads and validates the portfolio YAML; re-reads it when the file changes. */
export async function loadPortfolioConfig(): Promise<PortfolioConfig> {
  const { portfolioPath } = useRuntimeConfig()
  const path = resolve(process.cwd(), portfolioPath)

  let mtimeMs: number
  try {
    mtimeMs = (await stat(path)).mtimeMs
  }
  catch {
    throw configError(`Portfolio config not found at "${portfolioPath}". Copy portfolio.example.yaml to get started.`)
  }
  if (cache?.path === path && cache.mtimeMs === mtimeMs) return cache.config

  let raw: unknown
  try {
    raw = parse(await readFile(path, 'utf8'))
  }
  catch (e) {
    throw configError(`"${portfolioPath}" is not valid YAML: ${(e as Error).message}`)
  }

  const result = configSchema.safeParse(raw)
  if (!result.success) throw configError(`"${portfolioPath}" is invalid:\n${z.prettifyError(result.error)}`)

  const config: PortfolioConfig = {}
  for (const [userId, portfolio] of Object.entries(result.data)) config[userId.toUpperCase()] = portfolio
  cache = { path, mtimeMs, config }
  return config
}

/** The configured portfolio for a Kite user, or null if the user is not allowed. */
export async function getUserPortfolio(userId: string): Promise<UserPortfolio | null> {
  const config = await loadPortfolioConfig()
  return config[userId.toUpperCase()] ?? null
}
