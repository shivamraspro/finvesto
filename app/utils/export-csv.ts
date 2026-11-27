import type { PortfolioItem, PortfolioResponse } from '../../shared/types'
import type { RebalancePlan } from '../../shared/utils/rebalance'
import type { OutsideSellPlan } from '../../shared/utils/outside-sells'

export interface ExportInput {
  portfolio: PortfolioResponse
  /** Portfolio rows in the order shown on screen. */
  items: PortfolioItem[]
  plan: RebalancePlan | null
  outside: OutsideSellPlan
  settings: { extraCash: number, mode: string, minTradeValue: number, cashBufferPct: number }
  /** The price each row was planned with (manual prices applied). */
  planningPrice: (item: PortfolioItem) => number | null
  sortLabel: string
  /** Edited full rebalance: shares the user fixed per symbol. */
  pins?: Record<string, number>
  now?: Date
}

type Cell = string | number | null | undefined

const HEADER = [
  'Section', 'Name', 'Symbol', 'Qty', 'Sellable qty', 'Price', 'Price source', 'Value',
  'Current %', 'Target %', 'Target value', 'Drift pp', 'Trade', 'Trade qty', 'Trade amount', 'Qty after', 'After %', 'Set by you',
]

function cell(v: Cell): string {
  if (v == null) return ''
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(+v.toFixed(4)) : '') : v
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const row = (cells: Cell[]) => cells.map(cell).join(',')

/**
 * The dashboard as CSV: portfolio rows as shown, outside holdings picked for sale,
 * then the planner's inputs and totals so every figure can be re-derived.
 * Plain numbers (no ₹ or grouping) so a spreadsheet reads them as numbers.
 */
export function buildRebalanceCsv(input: ExportInput): string {
  const { portfolio: p, plan, outside, settings } = input
  const lines = new Map(plan?.lines.map(l => [l.symbol, l]) ?? [])
  const out: string[] = [row(HEADER)]
  // Targets are measured against holdings plus the cash being added (incl. outside sells).
  const planTotal = plan ? plan.valueBefore + plan.extraCash : p.totalValue

  for (const item of input.items) {
    const l = lines.get(item.symbol)
    const price = input.planningPrice(item)
    const manual = price != null && item.priceSource !== 'live' && price !== item.price
    out.push(row([
      'Portfolio', item.name, item.symbol, item.qty, item.sellableQty, price,
      manual ? 'manual' : item.priceSource, item.value, item.currentPct, item.target, (item.target / 100) * planTotal, item.driftPct,
      l?.side ?? '', l ? Math.abs(l.delta) : '', l?.side ? l.amount : '', l?.newQty, l?.afterPct,
      input.pins?.[item.symbol] != null ? 'yes' : '',
    ]))
  }

  for (const o of outside.orders) {
    const h = p.ignored.holdings.find(x => x.symbol === o.symbol)
    out.push(row([
      'Outside portfolio (selling)', '', o.symbol, h?.qty, h?.sellableQty, o.price, 'live', h?.value,
      '', '', '', '', 'SELL', o.qty, o.amount, h ? h.qty - o.qty : '', '', 'yes',
    ]))
  }

  const at = input.now ?? new Date()
  const summary: [string, Cell][] = [
    ['Exported at (IST)', new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(at)],
    ['Holdings fetched at (IST)', new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(p.fetchedAt))],
    ['Portfolio', p.portfolioName],
    ['Sorted by', input.sortLabel],
    ['Mode', settings.mode === 'full' && input.pins && Object.keys(input.pins).length ? 'full (edited)' : settings.mode],
    ['Target base (holdings + planner cash in)', planTotal],
    ['Money added', settings.extraCash || 0],
    ['Cash buffer %', settings.cashBufferPct],
    ['Min trade value', settings.minTradeValue],
    ['Cash in Kite', p.availableCash],
    ['Portfolio value (matched holdings)', p.totalValue],
    ['Outside holdings: count', p.ignored.count],
    ['Outside holdings: value', p.ignored.value],
    ['Outside sells: gross', outside.gross],
    ['Outside sells: net of buffer (added to planner cash)', outside.net],
    ['Planner cash in (money added + outside net)', (settings.extraCash || 0) + outside.net],
  ]
  if (plan) {
    summary.push(
      ['Plan: portfolio sells', plan.sells],
      ['Plan: buys', plan.buys],
      ['Plan: total sells incl. outside', plan.sells + outside.gross],
      ['Plan: left over', plan.leftover],
      ['Plan: value before', plan.valueBefore],
      ['Plan: value after', plan.valueAfter],
      ['Plan: largest drift before (pp)', plan.driftBefore],
      ['Plan: largest drift after (pp)', plan.driftAfter],
      ['Plan: trades', plan.tradeCount + outside.orders.length],
    )
  }
  else {
    summary.push(['Plan', 'none (missing prices or nothing to plan)'])
  }

  out.push('', row(['Summary', 'Value']), ...summary.map(([k, v]) => row([k, v])))
  return `${out.join('\r\n')}\r\n`
}

/** Saves text as a file via a temporary link. */
export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  // BOM so Excel opens UTF-8 (₹, names) correctly.
  const blob = new Blob(['﻿', text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
