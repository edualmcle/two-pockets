import type { Data, Holding } from './types'
import { showDate, today } from './dates'
import { factsheetLink, htmlDoc, pdfDoc, readDoc, textDoc, type Doc, type Found } from './reader'
import { fetchPage, getData, onMac, update } from './store'

const NOTHING = 'No price with a date was found there. Try the page or document that shows the current price per unit (often called NAV).'

const pdfFrom = async (bytes: Uint8Array) => {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({ data: bytes })
  const doc = await task.promise.catch(() => { throw new Error('This PDF could not be opened. It may be protected or damaged.') })
  try {
    const pages = []
    for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
      const { items } = await (await doc.getPage(n)).getTextContent()
      pages.push(items.flatMap((i) => ('str' in i ? [{ text: i.str, x: i.transform[4], y: i.transform[5], width: i.width }] : [])))
    }
    return pdfDoc(pages)
  } finally { void task.destroy() }
}

const toDoc = async (bytes: Uint8Array, type: string, url: string): Promise<Doc> => {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048))
  if (head.startsWith('%PDF')) return pdfFrom(bytes)
  const charset = /charset=["']?([\w-]+)/i.exec(type + ' ' + head)?.[1] ?? 'utf-8'
  let text: string
  try { text = new TextDecoder(charset).decode(bytes) } catch { text = new TextDecoder().decode(bytes) }
  return /<(!doctype|html|head|body|table|div)\b/i.test(text) ? htmlDoc(text, url) : textDoc(text)
}

/** Reads a page, the pages embedded in it, and the factsheet it links to. Works in the Mac version only. */
export const readLink = async (url: string, knownFactsheet?: string): Promise<Found> => {
  const load = async (u: string) => { const p = await fetchPage(u); return toDoc(p.bytes, p.type, p.url) }
  const page = await load(url)
  let from = page, found = readDoc(page, today(), true, url)
  // Banks often show the figures of the fund company inside their own page.
  if (!found) for (const frame of page.frames.slice(0, 4)) {
    const inner = await load(frame).catch(() => null)
    const f = inner && readDoc(inner, today(), true, frame)
    if (f) { found = { ...f, name: page.title ?? f.name }; from = inner; break }
  }
  if (!found) throw new Error(NOTHING)
  const sheet = factsheetLink(from) ?? factsheetLink(page)
  if (sheet && !found.mix && sheet !== knownFactsheet) {
    // Only an extra: the price does not depend on it.
    const s = await load(sheet).catch(() => null), extra = s && readDoc(s, today(), false)
    if (extra?.mix && (!extra.isin || !found.isin || extra.isin === found.isin)) found = { ...found, mix: extra.mix, mixFrom: sheet }
  } else if (found.mix) found.mixFrom = url
  return found
}

/** Reads a file that the user picked. Nothing leaves the device. */
export const readFile = async (file: File): Promise<Found> => {
  if (file.size > 15e6) throw new Error('This file is too large.')
  const found = readDoc(await toDoc(new Uint8Array(await file.arrayBuffer()), file.type, 'https://file.invalid/'), today(), false, file.name)
  if (!found) throw new Error(NOTHING)
  return { ...found, mixFrom: found.mix && file.name }
}

const lastPrice = (h: Holding) => { const day = Object.keys(h.prices ?? {}).sort().at(-1); return day ? { day, price: h.prices![day] } : undefined }

/** Why new figures should not be trusted for this investment, or null. */
export const doubt = (h: Holding, f: Found): string | null => {
  if (h.isin && !f.isins.includes(h.isin)) return f.isin ? `This is about another investment (${f.isin}, not ${h.isin}).` : `The number of this investment (${h.isin}) is not mentioned there any more.`
  if (h.priceCurrency && f.currency && h.priceCurrency !== f.currency) return `The price is now in ${f.currency}, not ${h.priceCurrency}.`
  const last = lastPrice(h)
  if (last && f.date >= last.day) {
    const change = f.price / last.price - 1
    if (Math.abs(change) > 0.25) return `The price would jump by ${Math.round(change * 100)}% since ${showDate(last.day)}, which is more than expected.`
  }
  return null
}

/** Adds what was found. With `replace`, prices from before are dropped, for example after changing to another fund. */
export const applyFound = (d: Data, h: Holding, f: Found, replace = false): Holding => {
  // Prices from before the first payment are not needed, apart from the one in force on that day.
  const first = [...d.entries.filter((e) => e.holdingId === h.id).map((e) => e.date), ...h.values.map((v) => v.date)].sort()[0] ?? f.date
  const all = { ...(replace ? {} : h.prices), ...f.prices }
  const days = Object.keys(all).sort()
  const from = days.filter((x) => x <= first).at(-1) ?? ''
  const prices = Object.fromEntries(days.filter((x) => x >= from).map((x) => [x, all[x]]))
  // A mix typed by hand is never overwritten.
  const mix = f.mix && (!h.mix || h.mixFrom) ? { mix: f.mix, mixFrom: f.mixFrom } : {}
  return { ...h, isin: (!replace && h.isin) || f.isin, priceCurrency: f.currency ?? (replace ? undefined : h.priceCurrency), prices, ...mix }
}

/* ---------- Checking links by itself ---------- */

export interface Check { at: number; busy?: boolean; problem?: string }
const checks = new Map<string, Check>()
const listeners = new Set<() => void>()
let snapshot: ReadonlyMap<string, Check> = new Map()
const set = (id: string, c: Check) => { checks.set(id, c); snapshot = new Map(checks); listeners.forEach((l) => l()) }
export const subscribeChecks = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const getChecks = () => snapshot

const replaceHolding = (h: Holding) => update((d) => ({ ...d, holdings: d.holdings.map((x) => (x.id === h.id ? h : x)) }))

export const checkLink = async (id: string) => {
  const h = getData()?.holdings.find((x) => x.id === id)
  if (!h?.link || h.track !== 'link' || checks.get(id)?.busy) return
  set(id, { at: Date.now(), busy: true })
  try {
    const found = await readLink(h.link, h.mix ? h.mixFrom : undefined)
    // It may have been edited while the page was loading.
    const d = getData(), now = d?.holdings.find((x) => x.id === id)
    if (!d || !now || now.link !== h.link || now.track !== 'link') return set(id, { at: Date.now() })
    const problem = doubt(now, found)
    if (problem) return set(id, { at: Date.now(), problem })
    const next = applyFound(d, now, found)
    // Saving only real changes keeps devices from overwriting each other for nothing.
    if (JSON.stringify(next) !== JSON.stringify(now)) replaceHolding(next)
    set(id, { at: Date.now() })
  } catch (e) { set(id, { at: Date.now(), problem: (e as Error).message }) }
}

const EVERY = 4 * 3600e3, AGAIN = 20 * 60e3
export const checkAllLinks = () => {
  if (!onMac() || document.hidden) return
  for (const h of getData()?.holdings ?? []) {
    const c = checks.get(h.id)
    if (h.link && h.track === 'link' && (!c || Date.now() - c.at > (c.problem ? AGAIN : EVERY))) void checkLink(h.id)
  }
}
