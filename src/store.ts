import { useSyncExternalStore } from 'react'
import type { Data } from './types'
import { emptyData } from './defaults'

const KEY = 'two-pockets'
const listeners = new Set<() => void>()

/** Checks that a parsed file is one of ours before it can replace anything. */
export const validate = (x: unknown): Data => {
  const d = x as Data
  const list = (v: unknown) => Array.isArray(v)
  const date = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  if (!d || typeof d !== 'object' || d.version !== 1 || !list(d.entries) || !list(d.categories) || !list(d.cycles) || !list(d.recurring) || !list(d.holdings) || !d.settings)
    throw new Error('This file is not a Two Pockets backup.')
  const kinds = ['expense', 'income', 'invest', 'divest', 'transfer', 'adjust']
  for (const e of d.entries)
    if (!e || !e.id || !date(e.date) || !Number.isInteger(e.amount) || !['study', 'personal'].includes(e.pocket) || !kinds.includes(e.kind))
      throw new Error('This backup has an entry that cannot be read, so nothing was changed.')
  const base = emptyData()
  return { ...base, ...d, settings: { ...base.settings, ...d.settings }, plan: { ...base.plan, ...d.plan } }
}

const load = (): Data | null => {
  const raw = localStorage.getItem(KEY)
  if (!raw) return null
  try {
    return validate(JSON.parse(raw))
  } catch {
    localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, raw)
    return null
  }
}

let state: Data | null = load()
let saveFailed = false
const emit = () => listeners.forEach((l) => l())

export const setData = (next: Data | null) => {
  state = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
    saveFailed = false
  } catch {
    saveFailed = true
  }
  emit()
}
export const update = (fn: (d: Data) => Data) => state && setData(fn(state))

// Keep several open tabs in step, so one cannot overwrite the other.
window.addEventListener('storage', (e) => {
  if (e.key === KEY || e.key === null) { state = load(); emit() }
})

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l) }
export const useData = () => useSyncExternalStore(subscribe, () => state)
export const useSaveFailed = () => useSyncExternalStore(subscribe, () => saveFailed)
