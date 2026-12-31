import type { Category, Data } from './types'
import { addDays, addMonths, monthOf, monthStart, today } from './dates'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

const cat = (id: string, name: string, pocket: Category['pocket'], kind: Category['kind'], oneOff?: boolean): Category =>
  ({ id, name, pocket, kind, ...(oneOff ? { oneOff } : {}) })

export const defaultCategories: Category[] = [
  cat('s-food', 'Food', 'study', 'expense'),
  cat('s-rent', 'Rent', 'study', 'expense'),
  cat('s-transport', 'Transport', 'study', 'expense'),
  cat('s-services', 'Phone & services', 'study', 'expense'),
  cat('s-health', 'Health', 'study', 'expense'),
  cat('s-supplies', 'Books & supplies', 'study', 'expense'),
  cat('s-tuition', 'Tuition', 'study', 'expense', true),
  cat('s-admin', 'Permits & paperwork', 'study', 'expense', true),
  cat('s-other', 'Other', 'study', 'expense'),
  cat('s-parents', 'From parents', 'study', 'income'),
  cat('s-in-other', 'Paid back & other', 'study', 'income'),
  cat('p-out', 'Drinks & going out', 'personal', 'expense'),
  cat('p-shopping', 'Shopping', 'personal', 'expense'),
  cat('p-subs', 'Subscriptions', 'personal', 'expense'),
  cat('p-gifts', 'Gifts', 'personal', 'expense'),
  cat('p-rides', 'Rides', 'personal', 'expense'),
  cat('p-travel', 'Travel', 'personal', 'expense', true),
  cat('p-other', 'Other', 'personal', 'expense'),
  cat('p-work', 'Work', 'personal', 'income'),
  cat('p-in-other', 'Paid back & other', 'personal', 'income'),
]

export const emptyData = (): Data => {
  const start = monthStart(monthOf(addMonths(today(), 1, 1)))
  return {
    version: 1,
    settings: { name: '', currency: 'CHF' },
    entries: [],
    categories: defaultCategories.map((c) => ({ ...c })),
    cycles: [],
    recurring: [],
    holdings: [],
    plan: { start, end: addDays(addMonths(start, 6), -1), overrides: {}, oneOffs: [], safety: 'likely' },
  }
}
