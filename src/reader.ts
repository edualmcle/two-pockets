/**
 * Reads the price of a fund or share from a web page, PDF or CSV.
 * It looks for words such as "NAV" or "Kurs" and for tables of dates and prices, never for a fixed place
 * on a page, so a new layout usually changes nothing. Everything here is pure, so it can be tested.
 */
export interface Doc {
  /** Pieces of text in reading order. */
  lines: string[]
  rows: string[][]
  title?: string
  frames: string[]
  links: { url: string; text: string }[]
  /** Everything, including data that charts carry in attributes. */
  raw: string
}
export interface Part { label: string; percent: number }
export interface Found {
  name?: string
  isin?: string
  /** Every investment number on the page. */
  isins: string[]
  currency?: string
  price: number
  date: string
  prices: Record<string, number>
  mix?: Part[]
  mixFrom?: string
}

const CUR = 'CHF|EUR|USD|GBP|JPY|SEK|NOK|DKK|CAD|AUD|SGD|HKD|PLN|Fr\\.?|€|\\$|£'
const symbols: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', fr: 'CHF', 'fr.': 'CHF' }
const clean = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim()
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y > 1980 && y < 2100 ? t.toISOString().slice(0, 10) : null
}

/* ---------- Turning a file into text ---------- */

const entity: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', euro: '€', pound: '£', eacute: 'é', egrave: 'è', agrave: 'à', uuml: 'ü', ouml: 'ö', auml: 'ä' }
const point = (n: number) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ')
export const unescapeHtml = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e: string) =>
  e[0] !== '#' ? entity[e] ?? all : point(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))))

export const htmlDoc = (html: string, base: string): Doc => {
  const seen = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
  const body = seen.replace(/<(script|style|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
  const text = (s: string) => clean(unescapeHtml(s.replace(/<[^>]+>/g, ' ')))
  const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? unescapeHtml(m[2] ?? m[3]) : '' }
  const absolute = (u: string) => { try { const x = new URL(u, base); return x.protocol === 'https:' ? x.href : '' } catch { return '' } }
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(seen)
  return {
    lines: body.replace(/<title[\s\S]*?<\/title>/i, ' ').split(/<[^>]+>/).map((s) => clean(unescapeHtml(s))).filter(Boolean),
    // Closing tags are optional in HTML, so rows and cells are cut where the next one opens.
    rows: body.split(/<tr\b/i).slice(1).map((r) => r.split(/<\/(?:tr|table)>/i)[0].split(/<t[dh]\b/i).slice(1).map((c) => text(`<td${c}`))),
    title: title ? text(title[1]) : undefined,
    frames: [...body.matchAll(/<iframe\b[^>]*>/gi)].map((m) => absolute(attr(m[0], 'src'))).filter(Boolean),
    links: [...body.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi)].map((m) => ({ url: absolute(attr(m[1], 'href')), text: text(m[2]) })).filter((l) => l.url),
    raw: unescapeHtml(seen).replace(/\\\//g, '/').replace(/<[^>]*>/g, ' '),
  }
}

export const textDoc = (text: string): Doc => {
  const separator = [';', '\t', ','].find((s) => (text.split('\n')[0] ?? '').includes(s)) ?? ';'
  const rows = text.split(/\r?\n/).map((l) => l.split(separator).map((c) => clean(c.replace(/^"|"$/g, ''))))
  return { rows, lines: rows.flat().filter(Boolean), frames: [], links: [], raw: text }
}

export interface PdfItem { text: string; x: number; y: number; width: number }
/** `pages` holds the positioned pieces of text of each page, with y growing upwards. */
export const pdfDoc = (pages: PdfItem[][]): Doc & { mix?: Part[] } => {
  const table = pages.map((items) => {
    const lines: PdfItem[][] = []
    for (const i of items.filter((x) => x.text.trim()).sort((a, b) => b.y - a.y)) {
      const line = lines.at(-1)
      if (line && Math.abs(line[0].y - i.y) < 2.5) line.push(i); else lines.push([i])
    }
    return lines.map((l) => {
      const out: PdfItem[] = []
      for (const i of l.sort((a, b) => a.x - b.x)) {
        const last = out.at(-1)
        // Pieces that touch are one cell.
        if (last && i.x - (last.x + last.width) < 3.5) { last.text += (i.x - (last.x + last.width) > 0.8 ? ' ' : '') + i.text; last.width = i.x + i.width - last.x } else out.push({ ...i })
      }
      return out.map((i) => ({ ...i, text: clean(i.text) }))
    })
  })
  const rows = table.flat().map((r) => r.map((c) => c.text))
  return { rows, lines: rows.flat(), title: rows[0]?.join(' '), frames: [], links: [], raw: rows.map((r) => r.join(' ')).join('\n'), mix: table.map(readMix).find(Boolean) }
}

/* ---------- Finding things in it ---------- */

const partNames: [RegExp, string][] = [
  [/^(equities|equity|stocks?|shares|actions|aktien|acciones|azioni)$/i, 'Shares'],
  [/^(bonds?|fixed income|obligations|obligationen|bonos|renta fija|obbligazioni)$/i, 'Bonds'],
  [/^(short[- ]term|cash|liquidit(y|ies|és|ät)|money market|court terme|liquidez)$/i, 'Cash'],
  [/^(other ?inv\w*\.?|others?|autres|andere|otros)( .*)?$/i, 'Other investments'],
  [/^(real estate|property|immobilier|immobilien)$/i, 'Property'],
]
/**
 * What a fund is made of, from a table with one column per kind of asset and a closing "Total" row.
 * Accepted only if the parts add up to that total of 100, so a misread table is dropped and not shown.
 */
const readMix = (rows: PdfItem[][]): Part[] | undefined => {
  const at = rows.findIndex((r) => r.some((c) => /asset allocation|allocation d.actifs|répartition par (classe|type) d.actifs|vermögensaufteilung|anlagekategorie/i.test(c.text)))
  if (at < 0) return
  const number = (s: string) => (/^\d{1,3}[.,]\d+$/.test(s) ? Number(s.replace(',', '.')) : NaN)
  const end = rows.findIndex((r, i) => i > at && r.some((c) => /^total$/i.test(c.text)) && r.filter((c) => !isNaN(number(c.text))).length > 2)
  if (end < 0 || end - at > 25) return
  const totals = rows[end].filter((c) => !isNaN(number(c.text)))
  const start = totals[0].x - 12
  const first = rows.findIndex((r, i) => i > at && r.filter((c) => c.x >= start && !isNaN(number(c.text))).length > 1)
  const heads = rows.slice(at + 1, first).flat().filter((c) => c.x + c.width >= start)
  const middle = (c: PdfItem) => c.x + c.width / 2
  const parts = totals.map((t, i) => {
    const mine = heads.filter((h) => totals.every((o, j) => j === i || Math.abs(middle(o) - middle(h)) >= Math.abs(middle(t) - middle(h)))).map((h) => h.text).join(' ')
    return { label: partNames.find(([re]) => re.test(mine))?.[1] ?? mine, percent: number(t.text) }
  })
  const whole = parts.pop()!
  const total = parts.reduce((a, p) => a + p.percent, 0)
  if (Math.abs(whole.percent - 100) > 0.05 || Math.abs(total - 100) > 0.1 || parts.some((p) => !p.label) || new Set(parts.map((p) => p.label)).size < parts.length) return
  return parts.filter((p) => p.percent > 0).sort((a, b) => b.percent - a.percent)
}

/** The last digit of an ISIN is a checksum, so random codes do not pass. */
export const isIsin = (s: string) => {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s)) return false
  const digits = [...s].map((c) => parseInt(c, 36)).join('')
  return [...digits].reverse().reduce((a, c, i) => { const n = Number(c) * (i % 2 ? 2 : 1); return a + (n > 9 ? n - 9 : n) }, 0) % 10 === 0
}
export const isinsIn = (s: string) => [...new Set(s.toUpperCase().match(/(?<![A-Z0-9])[A-Z]{2}[A-Z0-9]{9}\d(?![A-Z0-9])/g) ?? [])].filter(isIsin)

const months = [/^jan|^ene|^gen/i, /^feb|^f[ée]v/i, /^mar|^mär/i, /^apr|^avr|^abr/i, /^ma[iy]|^mag/i, /^jun|^juin|^giu/i, /^jul|^juil|^lug/i, /^aug|^ao[ûu]|^ago/i, /^sep|^set/i, /^oct|^okt|^ott/i, /^nov/i, /^de[czs]|^déc|^dic/i]
const month = (s: string) => months.findIndex((m) => m.test(s)) + 1
const DATE = '\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}|\\d{1,2}\\.? [A-Za-zéûä]{3,10}\\.? \\d{4}|[A-Za-z]{3,9}\\.? \\d{1,2}, \\d{4}'
/** Day first, as in Europe, unless the page has a date that only works month first. */
export const dateReader = (all: string) => {
  const pairs = [...all.matchAll(/(?<!\d)(\d{1,2})\/(\d{1,2})\/\d{4}/g)]
  const monthFirst = pairs.some((m) => Number(m[2]) > 12) && !pairs.some((m) => Number(m[1]) > 12)
  return (s: string): string | null => {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
    if (m) return iso(+m[1], +m[2], +m[3])
    if ((m = /^(\d{1,2})([./-])(\d{1,2})[./-](\d{4})$/.exec(s))) return monthFirst && m[2] === '/' ? iso(+m[4], +m[1], +m[3]) : iso(+m[4], +m[3], +m[1])
    if ((m = /^(\d{1,2})\.? (\S+?)\.? (\d{4})$/.exec(s))) return iso(+m[3], month(m[2]), +m[1])
    if ((m = /^([A-Za-z]+)\.? (\d{1,2}), (\d{4})$/.exec(s))) return iso(+m[3], month(m[1]), +m[2])
    return null
  }
}

export const readNumber = (s: string): number | null => {
  let t = s.replace(/['’\s\u00a0\u202f]/g, '')
  // Thousands come in groups of three, which also keeps dates such as 18.06.2030 out.
  if (!/^(\d+([.,]\d+)?|\d{1,3}(,\d{3})+(\.\d+)?|\d{1,3}(\.\d{3})+(,\d+)?)$/.test(t)) return null
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','))
  if (last >= 0) {
    const mark = t[last], other = mark === '.' ? ',' : '.'
    const groups = t.split(mark).length > 2 || (mark === ',' && !t.includes(other) && t.length - last === 4)
    t = t.replaceAll(other, '')
    t = groups ? t.replaceAll(mark, '') : t.replace(mark, '.')
  }
  const n = Number(t)
  return isFinite(n) && n > 0 ? n : null
}
const NUM = "\\d[\\d'’., \\u00a0\\u202f]*"
/** `loose` also takes a number without a currency, if it has decimals. */
const readAmount = (s: string, loose = true): { value: number; currency?: string } | null => {
  const m = new RegExp(`^(${CUR})?\\s?(${NUM}?)\\s?(${CUR})?$`, 'i').exec(clean(s))
  const c = m && (m[1] ?? m[3])
  if (!m || (!c && (!loose || !/[.,]\d/.test(m[2])))) return null
  const value = readNumber(m[2])
  return value ? { value, currency: c ? symbols[c.toLowerCase()] ?? c.toUpperCase() : undefined } : null
}

// Most specific first: a page can call many things "price", but only one "net asset value".
const labels = [
  "(?:latest |current |last )?(?:nav|net asset value)(?: per (?:share|unit))?|vni|vl|valeur (?:nette d.inventaire|liquidative)|niw|(?:netto)?inventarwert|valor liquidativo",
  "(?:latest |current |last |closing |share |unit |market )?price|(?:dernier )?cours|prix|(?:letzter |aktueller )?kurs|rücknahmepreis|anteilswert|precio|prezzo|close",
]

const findPrice = (d: Doc, date: (s: string) => string | null) => {
  for (const label of labels) {
    const alone = new RegExp(`^(?:${label})\\s?(?:\\(?(${CUR})\\)?)?\\s?[*:]*$`, 'i')
    const inline = new RegExp(`^(?:${label})\\s?:?\\s?((?:${CUR})\\s?${NUM}|${NUM}\\s?(?:${CUR}))(.*)$`, 'i')
    for (let i = 0; i < d.lines.length; i++) {
      const one = inline.exec(d.lines[i]), here = one && readAmount(one[1])
      if (here) return { ...here, date: dateIn([one[2], ...d.lines.slice(i + 1, i + 3)], date) }
      const head = alone.exec(d.lines[i])
      if (!head) continue
      const next = d.lines.slice(i + 1, i + 5)
      const j = next.findIndex((l) => readAmount(l))
      // Another label in between means that this one had no price.
      if (j < 0 || next.slice(0, j).some((l) => !date(l) && !new RegExp(`^(?:${CUR})$`, 'i').test(l))) continue
      const a = readAmount(next[j])!, unit = next.slice(0, j + 2).find((l) => new RegExp(`^(?:${CUR})$`, 'i').test(l)) ?? head[1]
      return { value: a.value, currency: a.currency ?? (unit ? symbols[unit.toLowerCase()] ?? unit.toUpperCase() : undefined), date: dateIn([...next.slice(0, j), ...next.slice(j + 1), ...d.lines.slice(i + 5, i + j + 4)], date) }
    }
  }
  return null
}
const dateIn = (lines: string[], date: (s: string) => string | null) => {
  for (const l of lines.slice(0, 3)) {
    const m = new RegExp(`(?<!\\d)(?:${DATE})(?!\\d)`).exec(l), got = m && date(m[0])
    if (got) return got
    // Stop at the next figure: a date after it belongs to that one.
    if (readAmount(l)) return null
  }
  return null
}

/** Dates with prices, from tables and from the data behind charts. */
const findHistory = (d: Doc, date: (s: string) => string | null) => {
  const out: Record<string, number> = {}
  let currency: string | undefined
  for (const m of d.raw.matchAll(new RegExp(`(?<!\\d)(${DATE})(?!\\d)[^\\]\\d](?:(?!${DATE})[^\\]]){0,60}?\\b(?:NAV|VNI|NIW|VL)\\s?:\\s?(${NUM})`, 'g'))) {
    const day = date(m[1]), v = readNumber(m[2].trim().replace(/[.,]$/, ''))
    if (day && v) out[day] = v
  }
  for (const r of d.rows) {
    const day = date(r[0] ?? ''), a = day && readAmount(r[1] ?? '')
    if (day && a) { out[day] = a.value; currency ??= a.currency }
  }
  return { prices: out, currency }
}

const asOf = (d: Doc, date: (s: string) => string | null) => {
  const m = new RegExp(`(?:as (?:of|at)|au|per|stand|stichtag|état au|a fecha de|al)\\s?:?\\s(${DATE})`, 'i').exec(d.lines.join('\n'))
  return m && date(m[1])
}

/** Null if there is no price that can be trusted. `today` is used for a live page that shows no date. */
export const readDoc = (d: Doc & { mix?: Part[] }, today: string, live = true, hint = ''): Found | null => {
  const date = dateReader(d.raw)
  const h = findHistory(d, date)
  const days = Object.keys(h.prices).filter((x) => x <= today).sort()
  let main = findPrice(d, date)
  // "NAV" can also be the heading of a table that starts with its oldest price.
  if (main?.date && days.length > 2 && main.date < days.at(-1)!) main = { ...main, value: h.prices[days.at(-1)!], date: days.at(-1)! }
  const day = main ? main.date ?? asOf(d, date) ?? days.find((x) => x === days.at(-1) && Math.abs(h.prices[x] / main.value - 1) < 0.001) ?? (live ? today : null) : days.length > 2 ? days.at(-1)! : null
  if (!day || day > today) return null
  const price = main?.value ?? h.prices[day]
  // A table of something else, such as payouts, is far away from the price.
  const near = days.filter((x) => x <= day && h.prices[x] > price / 4 && h.prices[x] < price * 4)
  const prices = Object.fromEntries(near.length > 2 || !main ? near.map((x) => [x, h.prices[x]]) : [])
  prices[day] = price
  const ids = isinsIn(d.raw), wanted = isinsIn(hint)
  return { name: d.title, isin: wanted.find((x) => ids.includes(x)) ?? (ids.length === 1 ? ids[0] : undefined) ?? (ids.length ? undefined : wanted[0]), isins: ids.length ? ids : wanted, currency: main?.currency ?? h.currency, price, date: day, prices, mix: d.mix }
}

/** The factsheet among the links of a page, in English if there is a choice. */
export const factsheetLink = (d: Doc) => {
  const all = d.links.filter((l) => /\.pdf($|\?)/i.test(l.url) && /fact-?_?sheet|\bfiche|(^|[/_-])fs[_-]/i.test(`${l.url.split('/').at(-1)} ${l.text}`))
  return (all.find((l) => /[_-]en([_-]|\.)/i.test(l.url)) ?? all[0])?.url
}
