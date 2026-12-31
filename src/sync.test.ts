import { describe, expect, it } from 'vitest'
import type { Data, Entry } from './types'
import { emptyData } from './defaults'
import { merge, same, stamp } from './merge'
import { SyncError, checkRepo, githubRemote, type Call } from './github'
import { syncOnce, type Side } from './engine'

const e = (id: string, amount = 100, x: Partial<Entry> = {}): Entry => ({ id, date: '2030-01-05', pocket: 'study', kind: 'expense', amount, createdAt: '2030-01-05T10:00', ...x })
const D = (...entries: Entry[]): Data => ({ ...emptyData(), entries })
const ids = (d: Data) => d.entries.map((x) => x.id).sort()

describe('merge', () => {
  const base = D(e('a'), e('b'))
  it('keeps additions from both sides', () => expect(ids(merge(base, D(e('a'), e('b'), e('l')), D(e('a'), e('b'), e('r'))))).toEqual(['a', 'b', 'l', 'r']))
  it('carries deletions over, in both directions', () => {
    expect(ids(merge(base, D(e('a')), base))).toEqual(['a'])
    expect(ids(merge(base, base, D(e('b'))))).toEqual(['b'])
  })
  it('lets an edit beat a deletion', () => expect(merge(base, D(e('a')), D(e('a'), e('b', 5, { u: '2' }))).entries).toHaveLength(2))
  it('takes the newer of two edits to one entry', () => {
    const l = D(e('a', 1, { u: '2030-01-01T10:00' }), e('b')), r = D(e('a', 2, { u: '2030-01-01T11:00' }), e('b'))
    expect(merge(base, l, r).entries.find((x) => x.id === 'a')!.amount).toBe(2)
    expect(merge(base, r, l).entries.find((x) => x.id === 'a')!.amount).toBe(2)
  })
  it('merges settings field by field', () => {
    const l = { ...base, settings: { ...base.settings, name: 'L' } }, r = { ...base, settings: { ...base.settings, currency: 'EUR' } }
    expect(merge(base, l, r).settings).toEqual({ name: 'L', currency: 'EUR' })
  })
  it('brings back a category that is still in use', () => {
    const c = { id: 'x', name: 'X', pocket: 'study' as const, kind: 'expense' as const }
    const b = { ...base, categories: [...base.categories, c] }
    expect(merge(b, base, { ...b, entries: [e('n', 1, { categoryId: 'x' })] }).categories.some((k) => k.id === 'x')).toBe(true)
  })
  it('stamps only what changed', () => {
    const next = stamp(base, { ...base, entries: [base.entries[0], { ...base.entries[1], amount: 7 }] }, 'T')
    expect(next.entries.map((x) => x.u)).toEqual([undefined, 'T'])
    expect(next.touched).toBeUndefined()
  })
})

/** A stand-in for the GitHub API with the same status codes. */
const fake = (isPrivate = true) => {
  const s = { text: undefined as string | undefined, sha: 0, puts: 0, beforePut: undefined as undefined | (() => Promise<void>), big: false, online: true }
  const enc = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t)))
  const call: Call = async (method, path, body: any) => {
    if (!s.online) throw new SyncError('offline', 'offline')
    if (path === 'repos/o/r') return { status: 200, body: { private: isPrivate } }
    if (path.includes('/git/blobs/')) return { status: 200, body: { content: enc(s.text!) } }
    if (method === 'GET') return s.text === undefined ? { status: 404, body: {} } : { status: 200, body: { content: s.big ? '' : enc(s.text), sha: String(s.sha) } }
    const hook = s.beforePut; s.beforePut = undefined; await hook?.()
    if (s.text !== undefined && body.sha === undefined) return { status: 422, body: {} }
    if (s.text !== undefined && body.sha !== String(s.sha)) return { status: 409, body: {} }
    s.text = new TextDecoder().decode(Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0))); s.sha++; s.puts++
    return { status: 200, body: {} }
  }
  return { s, remote: githubRemote(call, 'o/r'), call }
}
const device = (data: Data | null) => {
  const d = { data, base: null as Data | null }
  const side: Side = { data: () => d.data, base: () => d.base, apply: (x, b) => { d.data = x; d.base = b }, parse: (x) => x as Data }
  return { d, side, edit: (fn: (x: Data) => Data) => { d.data = stamp(d.data, fn(d.data!)) } }
}

describe('sync', () => {
  it('brings two devices together and then goes quiet', async () => {
    const g = fake(), mac = device(D(e('a', 100, { note: 'Café ☕ año' }))), phone = device(null)
    await syncOnce(mac.side, g.remote); await syncOnce(phone.side, g.remote)
    expect(phone.d.data!.entries[0].note).toBe('Café ☕ año')
    mac.edit((x) => ({ ...x, entries: [...x.entries, e('m')] })); phone.edit((x) => ({ ...x, entries: [e('p')] }))
    await syncOnce(mac.side, g.remote); await syncOnce(phone.side, g.remote); await syncOnce(mac.side, g.remote)
    expect(ids(mac.d.data!)).toEqual(['m', 'p'])
    expect(same(mac.d.data, phone.d.data)).toBe(true)
    const puts = g.s.puts
    await syncOnce(mac.side, g.remote); await syncOnce(phone.side, g.remote)
    expect(g.s.puts).toBe(puts)
  })
  it('loses nothing when two devices write at once, or while a sync is running', async () => {
    const g = fake(), a = device(D(e('a'))), b = device(null)
    await syncOnce(a.side, g.remote); await syncOnce(b.side, g.remote)
    a.edit((x) => ({ ...x, entries: [...x.entries, e('fromA')] })); b.edit((x) => ({ ...x, entries: [...x.entries, e('fromB')] }))
    g.s.beforePut = async () => { await syncOnce(b.side, g.remote); a.edit((x) => ({ ...x, entries: [...x.entries, e('late')] })) }
    await syncOnce(a.side, g.remote); await syncOnce(a.side, g.remote); await syncOnce(b.side, g.remote)
    expect(ids(a.d.data!)).toEqual(['a', 'fromA', 'fromB', 'late'])
    expect(same(a.d.data, b.d.data)).toBe(true)
  })
  it('keeps offline changes for later, reads large files, never uploads sample data', async () => {
    const g = fake(), a = device(D(e('a')))
    await syncOnce(a.side, g.remote)
    g.s.online = false; a.edit((x) => ({ ...x, entries: [...x.entries, e('off')] }))
    await expect(syncOnce(a.side, g.remote)).rejects.toThrow('offline')
    g.s.online = true; g.s.big = true
    await syncOnce(a.side, g.remote)
    const s = device({ ...D(e('sample')), sample: true })
    await syncOnce(s.side, g.remote)
    expect(ids(s.d.data!)).toEqual(['a', 'off'])
  })
  it('refuses a public repository and leaves a damaged file alone', async () => {
    await expect(checkRepo(fake(false).call, 'o/r')).rejects.toThrow('public')
    const g = fake(), a = device(D(e('a'))); g.s.text = '{oops'
    await expect(syncOnce(a.side, g.remote)).rejects.toThrow('damaged')
    expect(g.s.text).toBe('{oops')
  })
})
