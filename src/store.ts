import { useSyncExternalStore } from 'react'
import type { Data } from './types'
import { emptyData } from './defaults'
import { SyncError, checkRepo, directCall, githubRemote, type Call } from './github'
import { merge, stamp } from './merge'
import { syncOnce } from './engine'

const KEY = 'two-pockets', BASE_KEY = 'two-pockets-base', CONN_KEY = 'two-pockets-sync'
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

interface Connection { repo: string; token?: string }
export interface SyncStatus { state: 'off' | 'syncing' | 'ok' | 'offline' | 'error'; message?: string; at?: number; repo?: string }

/** `mac`: opened from the local server, which keeps the data in a file. `browser`: kept in localStorage. */
let mode: 'browser' | 'mac' = 'browser'
let state: Data | null = null
/** The content this device and the synced file last agreed on. */
let base: Data | null = null
let connection: Connection | null = null
let status: SyncStatus = { state: 'off' }
let saveFailed = false
let bootError = ''

const emit = () => listeners.forEach((l) => l())
const parse = (raw: string | null): Data | null => { try { return raw ? validate(JSON.parse(raw)) : null } catch { return null } }

/* ---------- Keeping the data on this device ---------- */

const readBrowser = () => {
  const raw = localStorage.getItem(KEY)
  state = parse(raw)
  if (raw && !state) localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, raw)
  base = parse(localStorage.getItem(BASE_KEY))
}

const local = async (path: string, body?: unknown) => {
  const res = await fetch(`${import.meta.env.BASE_URL}api/${path}`, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { 'X-Two-Pockets': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, body: await res.json() }
}

/** Downloads a public page through the local server, because browsers do not let one site read another. */
export const fetchPage = async (url: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string; url: string }> => {
  if (mode !== 'mac') throw new Error('Links can only be read by the Mac version.')
  const r = await local('read', { url }).catch(() => { throw new Error('Two Pockets is not running on this Mac. Open it again.') })
  if (r.status === 404) throw new Error('Quit Two Pockets in the Dock and open it again to finish the update.')
  if (r.status !== 200) throw new Error(r.body.error)
  return { bytes: Uint8Array.from(atob(r.body.content), (c) => c.charCodeAt(0)), type: r.body.type, url: r.body.url }
}

let rev = 0
let saved: Data | null = null
let dirty = false
let saving = false
const saveToMac = async () => {
  dirty = true
  if (saving) return
  saving = true
  try {
    while (dirty) {
      dirty = false
      const sent = state
      const r = await local('data', { rev, data: sent, base })
      if (r.status === 200) { rev = r.body.rev; saved = sent }
      else if (r.status === 409) {
        // Another window saved first: combine both.
        const file = (await local('data')).body
        rev = file.rev
        if (state && file.data) state = merge(saved, state, validate(file.data))
        base = file.base ? validate(file.base) : null
        saved = file.data
        dirty = true
      } else throw new Error(r.body.error)
    }
    saveFailed = false
  } catch {
    dirty = true
    saveFailed = true
    setTimeout(saveToMac, 3000)
  } finally { saving = false }
  emit()
}
const readMac = async () => {
  if (dirty || saving) return
  const { status: code, body } = await local('data')
  if (code !== 200) throw new Error(body.error)
  if (dirty || saving || (body.rev === rev && rev)) return
  rev = body.rev
  state = saved = body.data ? validate(body.data) : null
  base = body.base ? validate(body.base) : null
  emit()
}

const persist = () => {
  if (mode === 'mac') { void saveToMac(); return }
  try {
    if (state) localStorage.setItem(KEY, JSON.stringify(state)); else localStorage.removeItem(KEY)
    if (base) localStorage.setItem(BASE_KEY, JSON.stringify(base)); else localStorage.removeItem(BASE_KEY)
    saveFailed = false
  } catch { saveFailed = true }
}

export const setData = (next: Data | null) => {
  state = next && stamp(state, next)
  persist()
  emit()
  scheduleSync(2000)
}
export const update = (fn: (d: Data) => Data) => state && setData(fn(state))

/* ---------- Syncing with the private repository ---------- */

const macCall: Call = async (method, path, body) => {
  const r = await local('github', { method, path, body }).catch(() => { throw new SyncError('The Two Pockets app on this Mac is not running. Open it again.', 'other') })
  if (r.body.error === 'gh') throw new SyncError('GitHub sign-in on this Mac is missing. Run “gh auth login” in Terminal, then sync again.', 'auth')
  return r.body
}
const caller = (c: Connection): Call => (mode === 'mac' ? macCall : directCall(c.token ?? ''))
const device = () => (mode === 'mac' ? 'the Mac app' : /Mobi/.test(navigator.userAgent) ? 'a phone' : 'a browser')

let timer = 0
let running = false
let again = false
const scheduleSync = (ms: number) => {
  if (!connection) return
  clearTimeout(timer)
  timer = window.setTimeout(syncNow, ms)
}
export const syncNow = async () => {
  if (!connection) return
  if (running) { again = true; return }
  running = true
  clearTimeout(timer)
  const c = connection
  status = { ...status, state: 'syncing', repo: c.repo }
  emit()
  try {
    await syncOnce({
      data: () => state,
      base: () => base,
      apply: (d, b) => { if (connection !== c) return; state = d; base = b; persist(); emit() },
      parse: validate,
    }, githubRemote(caller(c), c.repo, undefined, device()))
    if (connection === c) status = { state: 'ok', at: Date.now(), repo: c.repo }
  } catch (e) {
    const known = e instanceof SyncError
    if (connection === c) status = { ...status, state: known && e.kind === 'offline' ? 'offline' : 'error', message: known ? e.message : 'Syncing failed. The app will try again.' }
  }
  running = false
  emit()
  if (again) { again = false; scheduleSync(300) }
}

/** Checks the key and repository first, so nothing is stored or sent unless both are right. */
export const connect = async (repo: string, token: string) => {
  const c = { repo, token }
  await checkRepo(directCall(token), repo)
  connection = c
  base = null
  localStorage.setItem(CONN_KEY, JSON.stringify(c))
  persist()
  await syncNow()
}
export const disconnect = () => {
  connection = null
  base = null
  localStorage.removeItem(CONN_KEY)
  status = { state: 'off' }
  persist()
  emit()
}
/** Removes the data from this device only. The synced copy stays. */
export const eraseDevice = () => {
  if (mode === 'browser') disconnect()
  setData(null)
}

/* ---------- Start ---------- */

export const start = async () => {
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    const ping = await local('ping').catch(() => null)
    if (ping?.body?.app === 'two-pockets') {
      mode = 'mac'
      try { await readMac() } catch (e) { bootError = (e as Error).message || 'Your data file could not be read.'; return }
      if (ping.body.repo) connection = { repo: ping.body.repo }
      addEventListener('beforeunload', (e) => { if (dirty || saving) e.preventDefault() })
    }
  }
  if (mode === 'browser') {
    readBrowser()
    try { connection = JSON.parse(localStorage.getItem(CONN_KEY) ?? 'null') } catch { connection = null }
    // Keep several open tabs in step, so one cannot overwrite the other.
    addEventListener('storage', (e) => {
      if (e.key !== KEY && e.key !== BASE_KEY && e.key !== null) return
      readBrowser(); emit()
    })
    void navigator.storage?.persist?.()
  }
  if (connection) status = { state: 'syncing', repo: connection.repo }
  const wake = async () => { if (mode === 'mac') await readMac().catch(() => {}); void syncNow() }
  addEventListener('online', wake)
  // On the way out, send what is waiting; on the way in, fetch what changed.
  document.addEventListener('visibilitychange', wake)
  setInterval(() => { if (!document.hidden) void wake() }, 45000)
  void syncNow()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l) }
export const useData = () => useSyncExternalStore(subscribe, () => state)
export const useSaveFailed = () => useSyncExternalStore(subscribe, () => saveFailed)
export const useSync = () => useSyncExternalStore(subscribe, () => status)
export const getData = () => state
export const onMac = () => mode === 'mac'
export const getBootError = () => bootError
