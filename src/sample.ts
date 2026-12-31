import type { Data, Entry } from './types'
import { emptyData, uid } from './defaults'
import { addDays, addMonths, monthEnd, monthOf, today } from './dates'

/** Invented numbers, generated relative to today, for trying the app out. */
export const sampleData = (): Data => {
  const d = emptyData()
  const now = today()
  const first = addMonths(monthOf(now) + '-01', -4)
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const add = (date: string, pocket: Entry['pocket'], kind: Entry['kind'], amount: number, categoryId?: string, note?: string, holdingId?: string) => {
    if (date <= now) d.entries.push({ id: uid(), date, pocket, kind, amount: Math.round(amount), categoryId, note, holdingId, createdAt: date + 'T12:00:00Z' })
  }
  add(first, 'personal', 'adjust', 42000, undefined, 'Starting balance')
  add(first, 'study', 'income', 720000, 's-parents', 'Autumn transfer')
  add(addDays(first, 9), 'study', 'expense', 65000, 's-tuition', 'Semester fee')
  d.holdings = [
    { id: 'managed', name: 'Balanced fund', type: 'fund', place: 'City Bank', prior: 40000, mix: [{ label: 'Shares', percent: 60 }, { label: 'Bonds', percent: 35 }, { label: 'Cash', percent: 5 }], values: [] },
    { id: 'fund', name: 'World index fund', type: 'etf', place: 'Online broker', values: [{ date: addDays(addMonths(first, 3), 9), at: addDays(addMonths(first, 3), 9) + 'T18:00:00Z', value: 24650 }] },
  ]
  for (let i = 0; i <= 4; i++) {
    const m = addMonths(first, i)
    const day = (n: number) => addDays(m, n)
    add(day(0), 'study', 'expense', 68000, 's-rent')
    add(day(4), 'study', 'expense', 1500, 's-services', 'Phone plan')
    add(day(2), 'personal', 'expense', 1200, 'p-subs', 'Music')
    add(day(8), 'personal', 'invest', 6000, undefined, undefined, 'fund')
    add(day(24), 'personal', 'income', 26000 + rnd() * 9000, 'p-work', 'Tutoring')
    for (let k = 1; k < 28; k += 2) add(day(k), 'study', 'expense', k % 3 ? 1050 : 2200 + rnd() * 2600, 's-food', k % 3 ? 'Canteen' : 'Groceries')
    for (let k = 3; k < 28; k += 7) add(day(k), 'study', 'expense', 360, 's-transport', 'Tram')
    for (let k = 5; k < 28; k += 7) add(day(k), 'personal', 'expense', 900 + rnd() * 2800, 'p-out')
    if (i % 2) add(day(17), 'personal', 'expense', 3500 + rnd() * 3000, 'p-shopping', 'Clothes')
  }
  d.cycles = [{ id: uid(), name: 'Autumn', start: first, end: monthEnd(monthOf(addMonths(first, 5))) }]
  const start = addMonths(first, 6)
  d.plan = { ...d.plan, start, end: addDays(addMonths(start, 5), -1), oneOffs: [{ id: uid(), label: 'Tuition', amount: 65000 }] }
  const next = addMonths(monthOf(now) + '-01', 1)
  d.recurring = [
    { id: uid(), pocket: 'personal', kind: 'invest', amount: 6000, holdingId: 'fund', day: 9, everyMonths: 1, next: addDays(next, 8) },
    { id: uid(), pocket: 'study', kind: 'expense', amount: 68000, categoryId: 's-rent', day: 1, everyMonths: 1, next, auto: true },
    { id: uid(), pocket: 'personal', kind: 'expense', amount: 1200, categoryId: 'p-subs', note: 'Music', day: 3, everyMonths: 1, next: addDays(next, 2) },
  ]
  d.settings.name = 'Alex'
  d.sample = true
  return d
}
