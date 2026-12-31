/** All money is stored as integer cents. All dates are local `YYYY-MM-DD` strings. */
export type Pocket = 'study' | 'personal'

/**
 * expense / income  – normal spending and earning
 * invest / divest   – money moved from cash into an investment and back
 * transfer          – from `pocket` into the other pocket
 * adjust            – signed correction (opening balance, reconciling with the bank)
 */
export type Kind = 'expense' | 'income' | 'invest' | 'divest' | 'transfer' | 'adjust'

export interface Entry {
  id: string
  date: string
  /** Only the month is known (imported from a monthly sheet). */
  monthOnly?: boolean
  pocket: Pocket
  kind: Kind
  /** Positive, except for `adjust`, which is signed. */
  amount: number
  categoryId?: string
  holdingId?: string
  note?: string
  createdAt: string
  /** When this record last changed, for merging devices. */
  u?: string
}

export interface Category {
  id: string
  name: string
  pocket: Pocket
  kind: 'expense' | 'income'
  /** Happens once in a while (tuition, permits): left out of monthly averages. */
  oneOff?: boolean
  u?: string
}

export interface Cycle { id: string; name: string; start: string; end: string; u?: string }

export interface Recurring {
  id: string
  pocket: Pocket
  kind: 'expense' | 'income' | 'invest'
  amount: number
  categoryId?: string
  holdingId?: string
  note?: string
  /** Day of month it falls on; clamped in short months. */
  day: number
  everyMonths: number
  next: string
  /** Added on its date without asking. Otherwise the app reminds. */
  auto?: boolean
  paused?: boolean
  u?: string
}

export type HoldingType = 'fund' | 'etf' | 'shares' | 'bonds' | 'pension' | 'savings' | 'crypto' | 'other'

export interface Holding {
  id: string
  name: string
  /** Put in before the app was used, so it never touched a tracked balance. */
  prior?: number
  type?: HoldingType
  /** Bank, broker or platform. */
  place?: string
  note?: string
  /** What a fund is made of, in percent. */
  mix?: { label: string; percent: number }[]
  /** Set when the mix was read from a document, so a newer one may replace it. */
  mixFrom?: string
  /** `price` is the price per unit that applied when the value was entered. */
  values: { date: string; at: string; value: number; price?: number }[]
  /** Web page about it. */
  link?: string
  /** How the value is kept up to date. Not set: only by hand. */
  track?: 'link' | 'document'
  /** Identifies the investment, so prices of another one are never mixed in. */
  isin?: string
  priceCurrency?: string
  /** Price of one unit by day. Not in cents, because prices can have more decimals. */
  prices?: Record<string, number>
  u?: string
}

export interface Plan {
  start: string
  end: string
  /** Monthly amount per category, replacing the average. */
  overrides: Record<string, number>
  oneOffs: { id: string; label: string; amount: number }[]
  safety: 'none' | 'likely' | 'safe'
}

export interface Data {
  version: 1
  settings: { name: string; currency: string; lastBackup?: string }
  entries: Entry[]
  categories: Category[]
  cycles: Cycle[]
  recurring: Recurring[]
  holdings: Holding[]
  plan: Plan
  sample?: boolean
  touched?: { settings?: string; plan?: string }
}

export interface Range { start: string; end: string }
