import type { Data, Holding } from './types'

/** JSON with sorted keys and no undefined values, so equal content always compares equal. */
export const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => JSON.stringify(k) + ':' + canonical(x)).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}
export const same = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b)

export const LISTS = ['entries', 'categories', 'cycles', 'recurring', 'holdings'] as const
type Item = { id: string; u?: string }

/** Marks every added or changed record with the time of the change, so merging knows which edit is newer. */
export const stamp = (prev: Data | null, next: Data, now = new Date().toISOString()): Data => {
  const out = { ...next }
  for (const key of LISTS) {
    if (prev && prev[key] === next[key]) continue
    const before = new Map((prev?.[key] as Item[] | undefined)?.map((x) => [x.id, x]))
    ;(out as Record<string, unknown>)[key] = (next[key] as Item[]).map((x) => {
      const old = before.get(x.id)
      return x === old || (old && same(old, x)) ? x : { ...x, u: now }
    })
  }
  const touched = { ...prev?.touched, ...next.touched }
  if (prev && !same(prev.settings, next.settings)) touched.settings = now
  if (prev && !same(prev.plan, next.plan)) touched.plan = now
  if (Object.keys(touched).length) out.touched = touched
  return out
}

/** Three-way merge of one list. `base` is what both sides last agreed on. An edit beats a deletion. */
const mergeList = (base: Item[], local: Item[], remote: Item[], both?: (b: Item | undefined, l: Item, r: Item) => Item): Item[] => {
  const b = new Map(base.map((x) => [x.id, x])), l = new Map(local.map((x) => [x.id, x])), r = new Map(remote.map((x) => [x.id, x]))
  const out: Item[] = []
  for (const id of new Set([...r.keys(), ...l.keys()])) {
    const B = b.get(id), L = l.get(id), R = r.get(id)
    if (L && R) out.push(same(L, R) || same(L, B) ? R : same(R, B) ? L : both ? both(B, L, R) : (L.u ?? '') > (R.u ?? '') ? L : R)
    else {
      const only = (L ?? R)!
      if (!B || !same(only, B)) out.push(only)
    }
  }
  return out
}

const mergeFields = <T extends object>(base: T | undefined, local: T, remote: T, localIsNewer: boolean): T => {
  const out: Record<string, unknown> = {}
  const get = (o: object | undefined, k: string) => (o as Record<string, unknown> | undefined)?.[k]
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const B = get(base, k), L = get(local, k), R = get(remote, k)
    out[k] = same(L, R) ? R : base && same(L, B) ? R : base && same(R, B) ? L : localIsNewer ? L : R
  }
  return out as T
}

/** Prices arrive by themselves on one device while details are edited on another, so investments merge field by field. */
const mergeHolding = (b: Item | undefined, l: Item, r: Item): Item => {
  const L = l as Holding, R = r as Holding, newer = (L.u ?? '') > (R.u ?? '')
  const out = mergeFields(b as Holding | undefined, L, R, newer)
  // Prices of two different investments must not be combined.
  if (L.prices && R.prices && L.isin === R.isin && L.link === R.link) out.prices = newer ? { ...R.prices, ...L.prices } : { ...L.prices, ...R.prices }
  return out
}

export const merge = (base: Data | null, local: Data, remote: Data): Data => {
  const out = { ...remote } as Data
  for (const key of LISTS)
    (out as unknown as Record<string, Item[]>)[key] = mergeList(base?.[key] ?? [], local[key], remote[key], key === 'holdings' ? mergeHolding : undefined)
  const newer = (k: 'settings' | 'plan') => (local.touched?.[k] ?? '') > (remote.touched?.[k] ?? '')
  out.settings = mergeFields(base?.settings, local.settings, remote.settings, newer('settings'))
  out.plan = mergeFields(base?.plan, local.plan, remote.plan, newer('plan'))
  const touched: NonNullable<Data['touched']> = {}
  for (const k of ['settings', 'plan'] as const) {
    const t = [local.touched?.[k], remote.touched?.[k]].filter((x): x is string => !!x).sort().at(-1)
    if (t) touched[k] = t
  }
  if (Object.keys(touched).length) out.touched = touched
  // Something deleted on one device may have just been used on the other: bring it back.
  const revive = <T extends Item>(list: T[], pools: T[][], used: (string | undefined)[]) => {
    const have = new Set(list.map((x) => x.id))
    const missing = [...new Set(used)].filter((id): id is string => !!id && !have.has(id))
    return [...list, ...missing.flatMap((id) => pools.flat().find((x) => x.id === id) ?? [])]
  }
  const users = [...out.entries, ...out.recurring]
  out.categories = revive(out.categories, [local.categories, remote.categories], users.map((x) => x.categoryId))
  out.holdings = revive(out.holdings, [local.holdings, remote.holdings], users.map((x) => x.holdingId))
  delete out.sample
  return out
}
