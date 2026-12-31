const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (y: number, m0: number, d: number) => {
  const t = new Date(Date.UTC(y, m0, d))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}
const parts = (d: string) => d.split('-').map(Number) as [number, number, number]

export const today = () => {
  const n = new Date()
  return iso(n.getFullYear(), n.getMonth(), n.getDate())
}
export const monthOf = (d: string) => d.slice(0, 7)
export const addDays = (d: string, n: number) => {
  const [y, m, day] = parts(d)
  return iso(y, m - 1, day + n)
}
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5)
export const monthStart = (month: string) => `${month}-01`
export const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return iso(y, m, 0)
}
/** Adds months, keeping `day` where the target month has it. */
export const addMonths = (d: string, n: number, day = parts(d)[2]) => {
  const [y, m] = parts(d)
  const first = iso(y, m - 1 + n, 1)
  const last = parts(monthEnd(monthOf(first)))[2]
  return `${monthOf(first)}-${pad(Math.min(day, last))}`
}
export const monthsIn = (r: { start: string; end: string }) => {
  const out: string[] = []
  for (let m = monthOf(r.start); m <= monthOf(r.end); m = monthOf(addMonths(m + '-01', 1))) out.push(m)
  return out
}
/** Length of an inclusive date range in months, with a fraction for the leftover days. */
export const monthSpan = (start: string, end: string) => {
  if (end < start) return 0
  const stop = addDays(end, 1)
  let whole = 0
  while (addMonths(start, whole + 1) <= stop) whole++
  const from = addMonths(start, whole)
  return whole + daysBetween(from, stop) / daysBetween(from, addMonths(start, whole + 1))
}

const fmt = (d: string, o: Intl.DateTimeFormatOptions, lang = 'en-GB') =>
  new Intl.DateTimeFormat(lang, { ...o, timeZone: 'UTC' }).format(new Date(d + 'T00:00Z'))
export const showDate = (d: string, lang?: string) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' }, lang)
export const showDay = (d: string, lang?: string) => fmt(d, { day: 'numeric', month: 'short' }, lang)
export const showMonth = (m: string, lang?: string) => fmt(m + '-01', { month: 'long', year: 'numeric' }, lang)
export const showMonthShort = (m: string, lang?: string) => fmt(m + '-01', { month: 'short' }, lang)
