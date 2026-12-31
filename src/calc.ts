import type { Data, Entry, Holding, HoldingType, Pocket, Range, Recurring } from './types'
import { addDays, addMonths, monthEnd, monthOf, monthSpan, monthsIn, today } from './dates'

export const other = (p: Pocket): Pocket => (p === 'study' ? 'personal' : 'study')
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const inRange = (e: Entry, r?: Range) => !r || (e.date >= r.start && e.date <= r.end)

/** What an entry does to the cash in a pocket. */
export const effect = (e: Entry, p: Pocket): number => {
  if (e.kind === 'transfer') return e.pocket === p ? -e.amount : e.amount
  if (e.pocket !== p) return 0
  return e.kind === 'expense' || e.kind === 'invest' ? -e.amount : e.amount
}

export const balance = (d: Data, p: Pocket, upTo?: string) =>
  sum(d.entries.filter((e) => !upTo || e.date <= upTo).map((e) => effect(e, p)))

export interface Summary {
  opening: number; income: number; spent: number; invested: number; moved: number; adjusted: number; closing: number
}
/** opening + income - spent - invested + moved + adjusted always equals closing. */
export const summarize = (d: Data, p: Pocket, r: Range): Summary => {
  const s: Summary = { opening: balance(d, p, addDays(r.start, -1)), income: 0, spent: 0, invested: 0, moved: 0, adjusted: 0, closing: balance(d, p, r.end) }
  for (const e of d.entries) {
    if (!inRange(e, r)) continue
    if (e.kind === 'transfer') s.moved += effect(e, p)
    else if (e.pocket !== p) continue
    else if (e.kind === 'income') s.income += e.amount
    else if (e.kind === 'expense') s.spent += e.amount
    else if (e.kind === 'invest') s.invested += e.amount
    else if (e.kind === 'divest') s.invested -= e.amount
    else s.adjusted += e.amount
  }
  return s
}

export const byCategory = (d: Data, p: Pocket, r: Range, kind: 'expense' | 'income' = 'expense') => {
  const totals = new Map<string, number>()
  for (const e of d.entries)
    if (e.pocket === p && e.kind === kind && inRange(e, r)) totals.set(e.categoryId ?? '', (totals.get(e.categoryId ?? '') ?? 0) + e.amount)
  return [...totals]
    .map(([id, total]) => ({ id, total, category: d.categories.find((c) => c.id === id) }))
    .sort((a, b) => b.total - a.total)
}

export const byMonth = (d: Data, p: Pocket, r: Range) =>
  monthsIn(r).map((month) => {
    const start = month + '-01', end = monthEnd(month)
    return { month, ...summarize(d, p, { start: start < r.start ? r.start : start, end: end > r.end ? r.end : end }) }
  })

export const fullRange = (d: Data, now = today()): Range => {
  // A starting balance is dated just before tracking begins and should not open an empty month.
  const dates = d.entries.filter((e) => e.kind !== 'adjust').map((e) => e.date).sort()
  return { start: dates[0] ?? monthOf(now) + '-01', end: dates.length && dates[dates.length - 1] > now ? dates[dates.length - 1] : now }
}

export interface Pace {
  /** Months the averages come from. */
  months: string[]
  /** Average monthly spending per everyday category, in cents. */
  categories: { id: string; average: number }[]
  monthly: number
  /** Month-to-month standard deviation of everyday spending. */
  spread: number
  /** True when there is no complete month yet and a partial one was scaled up. */
  rough: boolean
}

/** Everyday spending pace from the last complete months. One-off categories are left out. */
export const pace = (d: Data, p: Pocket, now = today(), maxMonths = 6): Pace => {
  const oneOff = new Set(d.categories.filter((c) => c.oneOff).map((c) => c.id))
  const mine = d.entries.filter((e) => e.pocket === p && e.kind === 'expense' && e.date <= now && !oneOff.has(e.categoryId ?? ''))
  const none: Pace = { months: [], categories: [], monthly: 0, spread: 0, rough: true }
  if (!mine.length) return none
  const first = mine.map((e) => e.date).sort()[0]
  const complete = monthsIn({ start: first, end: now }).filter((m) => monthEnd(m) <= now)
  // A month started late would drag the average down, so it is only used when it is all there is.
  const late = Number(first.slice(8)) > 7
  const usable = late && complete.length > 1 ? complete.slice(1) : complete
  const months = usable.slice(-maxMonths)
  const average = (list: Entry[], divisor: number) => {
    const t = new Map<string, number>()
    for (const e of list) t.set(e.categoryId ?? '', (t.get(e.categoryId ?? '') ?? 0) + e.amount)
    return [...t].map(([id, v]) => ({ id, average: v / divisor })).sort((a, b) => b.average - a.average)
  }
  if (!months.length) {
    // Never scale up from less than a week of data.
    const categories = average(mine, Math.max(monthSpan(first, now), 0.25))
    return { months: [monthOf(now)], categories, monthly: sum(categories.map((c) => c.average)), spread: 0, rough: true }
  }
  const used = mine.filter((e) => months.includes(monthOf(e.date)))
  const totals = months.map((m) => sum(used.filter((e) => monthOf(e.date) === m).map((e) => e.amount)))
  const mean = sum(totals) / totals.length
  const spread = totals.length > 1 ? Math.sqrt(sum(totals.map((t) => (t - mean) ** 2)) / (totals.length - 1)) : 0
  return { months, categories: average(used, months.length), monthly: mean, spread, rough: false }
}

/** The day the balance runs out at the given monthly pace, or null if it does not. */
export const runsOut = (cash: number, monthly: number, now = today()) => {
  if (monthly <= 0) return null
  if (cash <= 0) return now
  const months = cash / monthly
  if (months > 120) return null
  const whole = Math.floor(months)
  return addDays(addMonths(now, whole), Math.floor((months - whole) * 30.44))
}

const Z = { none: 0, likely: 0.84, safe: 1.65 }

/** How much the study pocket needs for the planned dates, and how much of it is missing. */
export const forecast = (d: Data, now = today()) => {
  const p = pace(d, 'study', now)
  const { start, end, overrides, oneOffs, safety } = d.plan
  const from = start > now ? start : now
  const months = monthSpan(from, end)
  const ids = new Set([...p.categories.map((c) => c.id), ...Object.keys(overrides)])
  const lines = [...ids]
    .filter((id) => id === '' || d.categories.some((c) => c.id === id && c.pocket === 'study' && !c.oneOff))
    .map((id) => {
      const average = p.categories.find((c) => c.id === id)?.average ?? 0
      const monthly = overrides[id] ?? average
      return { id, average, monthly, total: monthly * months }
    })
    .sort((a, b) => b.average - a.average)
  const monthly = sum(lines.map((l) => l.monthly))
  const everyday = monthly * months
  const oneOffTotal = sum(oneOffs.map((o) => o.amount))
  // Spread of a sum of `months` future months, plus the uncertainty of the average itself.
  const n = Math.max(p.months.length, 1)
  const cushion = Z[safety] * p.spread * Math.sqrt(months + (months * months) / n)
  const need = everyday + oneOffTotal + cushion
  const cash = balance(d, 'study', now)
  const gap = start > now ? monthSpan(addDays(now, 1), addDays(start, -1)) * p.monthly : 0
  const available = cash - gap
  return { pace: p, from, end, months, lines, monthly, everyday, oneOffTotal, cushion, need, cash, gap, available, ask: Math.max(0, need - available), left: Math.max(0, available - need) }
}

/** Average personal flows over the pace months, for a simple projection. */
export const personalOutlook = (d: Data, now = today()) => {
  const spending = pace(d, 'personal', now)
  const first = d.entries.filter((e) => e.pocket === 'personal' && e.kind !== 'adjust').map((e) => e.date).sort()[0]
  if (!first) return null
  const complete = monthsIn({ start: first, end: now }).filter((m) => monthEnd(m) <= now).slice(-6)
  const months = complete.length ? complete : [monthOf(now)]
  const rows = months.map((m) => summarize(d, 'personal', { start: m + '-01', end: monthEnd(m) }))
  const avg = (k: keyof Summary) => sum(rows.map((r) => r[k])) / rows.length
  const income = avg('income'), spent = avg('spent'), invested = avg('invested')
  return { months, income, spent, invested, net: income - spent - invested, cash: balance(d, 'personal', now), rough: !complete.length || spending.rough }
}

export const holdingTypes: Record<HoldingType, string> = {
  fund: 'Managed fund', etf: 'Index fund or ETF', shares: 'Shares', bonds: 'Bonds', pension: 'Pension', savings: 'Savings account', crypto: 'Crypto', other: 'Other',
}

/** The unit price in force on a day: the last one until then, or else the first one known. */
export const priceOn = (prices: Record<string, number> | undefined, date: string) => {
  const days = Object.keys(prices ?? {}).sort()
  const day = days.filter((x) => x <= date).at(-1) ?? days[0]
  return day ? { day, price: prices![day] } : undefined
}

/**
 * What was put in and what it is worth, now or at the end of an earlier day.
 * With unit prices, the last value entered and every payment since then grow with the price from their own day on.
 */
export const holdingState = (d: Data, h: Holding, upTo = '9999') => {
  const moves = d.entries.filter((e) => e.holdingId === h.id && (e.kind === 'invest' || e.kind === 'divest') && e.date <= upTo)
  const signed = (e: Entry) => (e.kind === 'invest' ? e.amount : -e.amount)
  const contributed = (h.prior ?? 0) + sum(moves.map(signed))
  const last = h.values.filter((v) => v.date <= upTo).sort((a, b) => (a.date + a.at < b.date + b.at ? -1 : 1)).at(-1)
  const since = last ? moves.filter((e) => e.date > last.date || (e.date === last.date && e.createdAt > last.at)) : moves
  const now = h.track ? priceOn(h.prices, upTo) : undefined
  const grown = (cents: number, date: string, price = priceOn(h.prices, date)?.price) => (now && price ? (cents * now.price) / price : cents)
  // Nobody knows when earlier money went in, so it counts from the first payment that is known.
  const start = moves.map((e) => e.date).sort()[0] ?? Object.keys(h.prices ?? {}).sort()[0] ?? ''
  const opening = last ? grown(last.value, last.date, last.price) : grown(h.prior ?? 0, start)
  return { contributed, value: Math.round(opening + sum(since.map((e) => grown(signed(e), e.date)))), updated: last?.date, priced: now }
}

/** Month-end values since the first contribution or value. */
export const holdingHistory = (d: Data, h: Holding, now = today()) => {
  const first = [...d.entries.filter((e) => e.holdingId === h.id).map((e) => e.date), ...h.values.map((v) => v.date)].sort()[0]
  if (!first || first > now) return []
  return monthsIn({ start: first, end: now }).map((month) => {
    const end = monthEnd(month)
    const { contributed, value } = holdingState(d, h, end > now ? now : end)
    return { month, contributed, value }
  })
}

/** Repeating contributions, per month. */
export const monthlyInto = (d: Data, h: Holding) => sum(d.recurring.filter((r) => r.holdingId === h.id && r.kind === 'invest' && !r.paused).map((r) => r.amount / r.everyMonths))

export const groupHoldings = (d: Data, by: 'name' | 'type' | 'place') => {
  const groups = new Map<string, { key: string; label: string; value: number }>()
  for (const h of d.holdings) {
    const label = by === 'name' ? h.name : by === 'type' ? (h.type ? holdingTypes[h.type] : 'Type not set') : h.place?.trim() || 'Place not set'
    // Two investments may share a name, but the same bank typed in another case is one place.
    const key = by === 'name' ? h.id : label.toLowerCase()
    const g = groups.get(key) ?? { key, label, value: 0 }
    g.value += holdingState(d, h).value
    groups.set(key, g)
  }
  return [...groups.values()].sort((a, b) => b.value - a.value)
}

/** Entries logged at least three times with the same amount: offered as one-tap shortcuts. */
export const frequent = (d: Data, p: Pocket, limit = 5) => {
  const seen = new Map<string, { entry: Entry; count: number }>()
  for (const e of d.entries.filter((x) => x.pocket === p && x.kind === 'expense').slice(-300)) {
    const key = [e.categoryId, e.note?.trim().toLowerCase() ?? '', e.amount].join('|')
    const s = seen.get(key)
    seen.set(key, { entry: e, count: (s?.count ?? 0) + 1 })
  }
  // Recurring items have their own reminders.
  const recurring = new Set(d.recurring.map((r) => `${r.categoryId}|${r.amount}`))
  return [...seen.values()].filter((s) => s.count >= 3 && !recurring.has(`${s.entry.categoryId}|${s.entry.amount}`))
    .sort((a, b) => b.count - a.count).slice(0, limit).map((s) => s.entry)
}

/** Repeating entries waiting for the user. Automatic ones are added by `logDue`, unless `all` is set. */
export const due = (d: Data, now = today(), all = false) => d.recurring.filter((r) => r.next <= now && !r.paused && (all || !r.auto)).sort((a, b) => (a.next < b.next ? -1 : 1))

export type RepeatMode = 'auto' | 'ask' | 'paused'
export const repeatMode = (r: Recurring): RepeatMode => (r.paused ? 'paused' : r.auto ? 'auto' : 'ask')
/** Moves the next date to the first one that is not before `from`. */
export const nextFrom = (r: Recurring, from: string): Recurring => {
  let next = r.next
  while (next < from) next = addMonths(next, r.everyMonths, r.day)
  return next === r.next ? r : { ...r, next }
}
export const setRepeatMode = (r: Recurring, mode: RepeatMode, now = today()): Recurring => ({
  // Dates that passed during a pause were left out on purpose.
  ...(r.paused && mode !== 'paused' ? nextFrom(r, now) : r), auto: mode === 'auto' || undefined, paused: mode === 'paused' || undefined,
})

/** Adds one occurrence and moves on. The id comes from the date, so two devices can never add it twice. */
export const logOnce = (d: Data, id: string, at = new Date().toISOString()): Data => {
  const r = d.recurring.find((x) => x.id === id)
  if (!r) return d
  const entry: Entry = { id: `${r.id}-${r.next}`, date: r.next, pocket: r.pocket, kind: r.kind, amount: r.amount, categoryId: r.categoryId, holdingId: r.holdingId, note: r.note, createdAt: at }
  return {
    ...d,
    entries: d.entries.some((e) => e.id === entry.id) ? d.entries : [...d.entries, entry],
    recurring: d.recurring.map((x) => (x === r ? { ...r, next: addMonths(r.next, r.everyMonths, r.day) } : x)),
  }
}
/** Adds everything automatic that is due, including dates missed while the app was closed. */
export const logDue = (d: Data, now = today()): Data => {
  let out = d
  for (const { id } of d.recurring.filter((r) => r.auto && !r.paused))
    while (out.recurring.find((r) => r.id === id)!.next <= now) out = logOnce(out, id)
  return out
}
