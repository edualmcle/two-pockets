import { jsPDF } from 'jspdf'
import type { Data, Pocket, Range } from './types'
import { balance, byCategory, byMonth, forecast, holdingState, pace, sum, summarize } from './calc'
import { addDays, monthOf, showDate, showDay, showMonth, showMonthShort, today } from './dates'
import { amount } from './money'
import { defaultCategories } from './defaults'
import { entryTitle } from './screens/Activity'

export type Lang = 'en' | 'es'
export interface ReportOptions { range: Range; title: string; lang: Lang; forecast: boolean; entries: boolean; personal: boolean }

const text = {
  en: {
    locale: 'en-GB', report: 'Study finances', by: 'Prepared by', on: 'on', to: 'to', study: 'Study money', personal: 'Personal money',
    lead: (r: string, s: string, l: string) => `Received ${r}, spent ${s}, and ${l} is left.`,
    opening: 'At the start', income: 'Received', spent: 'Spent', invested: 'Invested', moved: 'Moved between pockets', adjusted: 'Corrections', closing: 'At the end',
    perMonth: 'Spent per month', where: 'Where it went', category: 'Category', total: 'Total', share: 'Share', monthly: 'Usual month', oneOff: 'one-off', noCategory: 'No category',
    months: 'Month by month', month: 'Month', next: 'Looking ahead', planFor: (a: string, b: string, n: string) => `Plan for ${a} to ${b} (${n} months)`,
    everyday: (n: string, m: string) => `Everyday costs: ${n} months at ${m}`, cushion: 'Safety cushion', need: 'Total needed', cash: 'Available today', gap: 'Spending until the plan starts',
    ask: 'Amount to send', enough: 'Nothing to send. Left over', basis: (a: string, b: string) => `Based on average spending from ${a} to ${b}. One-off costs are planned separately.`, rough: 'Rough estimate: there is no complete month of spending yet.',
    entries: 'All study entries', date: 'Date', what: 'What', sum: 'Amount', page: (a: number, b: number) => `Page ${a} of ${b}`, investments: 'Investments', contributed: 'Put in', worth: 'Worth', correction: 'Correction', transferOut: 'Moved to personal', transferIn: 'Moved from personal', none: 'No spending in this period.',
  },
  es: {
    locale: 'es-ES', report: 'Finanzas de estudios', by: 'Preparado por', on: 'el', to: 'al', study: 'Dinero para estudios', personal: 'Dinero personal',
    lead: (r: string, s: string, l: string) => `Recibido: ${r}. Gastado: ${s}. Quedan ${l}.`,
    opening: 'Al inicio', income: 'Recibido', spent: 'Gastado', invested: 'Invertido', moved: 'Movido entre cuentas', adjusted: 'Correcciones', closing: 'Al final',
    perMonth: 'Gasto por mes', where: 'En qué se gastó', category: 'Categoría', total: 'Total', share: 'Parte', monthly: 'Mes habitual', oneOff: 'único', noCategory: 'Sin categoría',
    months: 'Mes a mes', month: 'Mes', next: 'Próximo período', planFor: (a: string, b: string, n: string) => `Plan del ${a} al ${b} (${n} meses)`,
    everyday: (n: string, m: string) => `Gastos habituales: ${n} meses a ${m}`, cushion: 'Margen de seguridad', need: 'Total necesario', cash: 'Disponible hoy', gap: 'Gasto hasta el inicio del plan',
    ask: 'Cantidad a enviar', enough: 'No hace falta enviar nada. Sobran', basis: (a: string, b: string) => `Según el gasto medio de ${a} a ${b}. Los gastos únicos se planifican aparte.`, rough: 'Estimación aproximada: todavía no hay un mes completo de gastos.',
    entries: 'Todos los movimientos de estudios', date: 'Fecha', what: 'Concepto', sum: 'Importe', page: (a: number, b: number) => `Página ${a} de ${b}`, investments: 'Inversiones', contributed: 'Aportado', worth: 'Valor', correction: 'Corrección', transferOut: 'Movido a personal', transferIn: 'Movido desde personal', none: 'Sin gastos en este período.',
  },
}
const spanish: Record<string, string> = {
  's-food': 'Comida', 's-rent': 'Alquiler', 's-transport': 'Transporte', 's-services': 'Teléfono y servicios', 's-health': 'Salud', 's-supplies': 'Libros y material', 's-tuition': 'Matrícula', 's-admin': 'Permisos y trámites', 's-other': 'Otros', 's-parents': 'De mis padres', 's-in-other': 'Devoluciones y otros',
  'p-out': 'Bebidas y actividades', 'p-shopping': 'Compras', 'p-subs': 'Suscripciones', 'p-gifts': 'Regalos', 'p-rides': 'Trayectos', 'p-travel': 'Viajes', 'p-other': 'Otros', 'p-work': 'Trabajo', 'p-in-other': 'Devoluciones y otros',
}

const INK: [number, number, number] = [20, 26, 38], SOFT: [number, number, number] = [92, 101, 119], RULE: [number, number, number] = [214, 219, 229]
const COLOR: Record<Pocket, [number, number, number]> = { study: [42, 95, 208], personal: [200, 87, 27] }

export const buildReport = (d: Data, o: ReportOptions): jsPDF => {
  const t = text[o.lang]
  const now = today()
  const r = { start: o.range.start, end: o.range.end > now && o.range.start <= now ? now : o.range.end }
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = 20, R = 190, W = R - L, BOTTOM = 276
  let y = 24
  const cur = d.settings.currency
  const money = (c: number, dec = true) => `${cur} ${amount(c, dec)}`
  // The built-in PDF fonts only cover Latin text; anything else (emoji) would print as garbage.
  const clean = (s: string) => s.normalize('NFC').replace(/[−‐‑]/g, '-').replace(/[^\x20-\x7e\xa0-\xff€–—‘’“”…•]/gu, '').trim()
  const font = (size: number, bold = false, color = INK) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color) }
  const put = (s: string, x: number, yy: number, align: 'left' | 'right' | 'center' = 'left') => doc.text(clean(s), x, yy, { align })
  const fit = (s: string, w: number) => { let v = clean(s); if (doc.getTextWidth(v) <= w) return v; while (v && doc.getTextWidth(v + '...') > w) v = v.slice(0, -1); return v + '...' }
  const room = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 24 } }
  const heading = (s: string, keep = 30) => { room(keep); font(13, true); put(s, L, y); y += 7 }
  const rule = (yy: number) => { doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(L, yy, R, yy) }
  const catName = (id: string) => {
    const c = d.categories.find((x) => x.id === id)
    if (!c) return t.noCategory
    const renamed = defaultCategories.find((x) => x.id === id)?.name !== c.name
    return o.lang === 'es' && !renamed && spanish[id] ? spanish[id] : c.name
  }

  const line = (label: string, value: string, strong = false) => {
    room(7)
    if (strong) rule(y - 4.6)
    font(10, strong); put(fit(label, W - 45), L, y); put(value, R, y, 'right'); y += 6.4
  }

  const pocketPart = (p: Pocket) => {
    const s = summarize(d, p, r), months = byMonth(d, p, r), cats = byCategory(d, p, r), usual = pace(d, p)
    font(12); doc.setTextColor(...SOFT)
    put(t.lead(money(s.income), money(s.spent), money(s.closing)), L, y); y += 9
    const rows: [string, number][] = [[t.opening, s.opening], [t.income, s.income], [t.spent, -s.spent]]
    if (s.invested) rows.push([t.invested, -s.invested])
    if (s.moved) rows.push([t.moved, s.moved])
    if (s.adjusted) rows.push([t.adjusted, s.adjusted])
    rows.forEach(([a, b]) => line(a, money(b)))
    line(t.closing, money(s.closing), true)
    y += 6

    if (s.spent > 0) {
      if (months.length > 1) {
        heading(t.perMonth, 62)
        const h = 40, base = y + h + 3, max = Math.max(...months.map((m) => m.spent), 1), step = W / months.length, bar = Math.min(16, step * 0.6)
        rule(base)
        const wide = step >= 14, every = Math.ceil(9 / step)
        months.forEach((m, i) => {
          const x = L + step * i + (step - bar) / 2, bh = (Math.max(m.spent, 0) / max) * (h - 4)
          doc.setFillColor(...COLOR[p])
          if (bh > 0.1) doc.rect(x, base - bh, bar, bh, 'F')
          if (wide && m.spent > 0) { font(8.5); put(amount(m.spent, false), x + bar / 2, base - bh - 1.6, 'center') }
          if (i % every === 0) { font(8.5, false, SOFT); put(showMonthShort(m.month, t.locale), x + bar / 2, base + 4.6, 'center') }
        })
        y = base + 15
      }
      heading(t.where, 34)
      font(8.5, false, SOFT); put(t.category, L, y); put(t.total, 138, y, 'right'); put(t.share, 156, y, 'right'); put(t.monthly, R, y, 'right'); y += 6
      const biggest = cats[0].total
      for (const c of cats) {
        room(8)
        font(10); put(fit(catName(c.id) + (c.category?.oneOff ? ` (${t.oneOff})` : ''), 52), L, y)
        doc.setFillColor(...COLOR[p]); const w = (Math.max(c.total, 0) / biggest) * 36; if (w > 0.2) doc.rect(L + 54, y - 2.7, w, 3, 'F')
        put(amount(c.total), 138, y, 'right'); put(`${Math.round((c.total / s.spent) * 100)}%`, 156, y, 'right')
        const avg = c.category?.oneOff ? undefined : usual.categories.find((x) => x.id === c.id)?.average
        put(avg === undefined ? '-' : amount(avg), R, y, 'right'); y += 6.4
      }
      y += 6
    } else { font(10, false, SOFT); put(t.none, L, y); y += 10 }

    if (months.length > 1) {
      heading(t.months, 28)
      const cols = p === 'personal' ? [105, 135, 163, R] : [115, 152, R]
      font(8.5, false, SOFT); put(t.month, L, y)
      ;(p === 'personal' ? [t.income, t.spent, t.invested, t.closing] : [t.income, t.spent, t.closing]).forEach((h, i) => put(h, cols[i], y, 'right')); y += 6
      for (const m of months) {
        room(8); font(10); put(showMonth(m.month, t.locale), L, y)
        ;(p === 'personal' ? [m.income, m.spent, m.invested, m.closing] : [m.income, m.spent, m.closing]).forEach((v, i) => put(amount(v), cols[i], y, 'right')); y += 6.4
      }
      y += 6
    }
  }

  // Header
  font(22, true); put(t.report, L, y); y += 8
  font(11, false, SOFT); put(`${o.title ? o.title + ': ' : ''}${showDate(r.start, t.locale)} ${t.to} ${showDate(r.end, t.locale)}`, L, y); y += 5.5
  font(9, false, SOFT); put(`${d.settings.name ? `${t.by} ${d.settings.name} ${t.on} ` : ''}${showDate(now, t.locale)}`, L, y); y += 12
  pocketPart('study')

  if (o.forecast && d.plan.end >= d.plan.start && d.plan.end >= now) {
    const f = forecast(d)
    const n = String(Number(f.months.toFixed(1)))
    // Keep the whole calculation on one page.
    room(62 + d.plan.oneOffs.length * 6.4)
    heading(t.next)
    font(10, false, SOFT); put(t.planFor(showDate(f.from, t.locale), showDate(f.end, t.locale), n), L, y); y += 8
    line(t.everyday(n, money(f.monthly, false)), money(f.everyday, false))
    d.plan.oneOffs.filter((x) => x.amount).forEach((x) => line(o.lang === 'es' && x.label === 'Tuition' ? 'Matrícula' : o.lang === 'es' && x.label === 'Permits & paperwork' ? 'Permisos y trámites' : x.label || t.oneOff, money(x.amount, false)))
    if (f.cushion) line(t.cushion, money(f.cushion, false))
    line(t.need, money(f.need, false), true)
    line(t.cash, money(-f.cash, false))
    if (f.gap) line(t.gap, money(f.gap, false))
    y += 3
    doc.setFillColor(...COLOR.study); doc.rect(L, y - 3, W, 14, 'F')
    font(12, true, [255, 255, 255]); put(f.ask > 0 ? t.ask : t.enough, L + 5, y + 5.4); put(money(f.ask > 0 ? Math.ceil(f.ask / 1000) * 1000 : f.left, false), R - 5, y + 5.4, 'right'); y += 17
    font(8.5, false, SOFT)
    if (f.pace.rough) put(t.rough, L, y)
    else put(t.basis(showMonth(f.pace.months[0], t.locale), showMonth(f.pace.months.at(-1)!, t.locale)), L, y)
    y += 12
  }

  if (o.personal) {
    doc.addPage(); y = 24
    font(18, true); put(t.personal, L, y); y += 9
    pocketPart('personal')
    if (d.holdings.length) {
      heading(t.investments)
      font(8.5, false, SOFT); put(t.contributed, 150, y, 'right'); put(t.worth, R, y, 'right'); y += 6
      const rows = d.holdings.map((h) => ({ h, ...holdingState(d, h, r.end) })).filter((x) => x.contributed || x.value).sort((a, b) => b.value - a.value)
      const row = (name: string, put_: number, worth: number, strong = false) => {
        room(8); if (strong) rule(y - 4.6)
        font(10, strong); put(fit(name, 100), L, y); put(amount(put_), 150, y, 'right'); put(amount(worth), R, y, 'right'); y += 6.4
      }
      rows.forEach((x) => row(x.h.place ? `${x.h.name} (${x.h.place})` : x.h.name, x.contributed, x.value))
      if (rows.length > 1) row(t.total, sum(rows.map((x) => x.contributed)), sum(rows.map((x) => x.value)), true)
    }
  }

  if (o.entries) {
    doc.addPage(); y = 24
    font(18, true); put(t.entries, L, y); y += 9
    const head = () => { font(8.5, false, SOFT); put(t.date, L, y); put(t.what, 50, y); put(t.sum, R, y, 'right'); y += 6 }
    head()
    const list = d.entries.filter((e) => (e.pocket === 'study' || e.kind === 'transfer') && e.date >= r.start && e.date <= r.end).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1))
    for (const e of list) {
      if (y + 6 > BOTTOM) { doc.addPage(); y = 24; head() }
      const base = e.kind === 'transfer' ? (e.pocket === 'study' ? t.transferOut : t.transferIn) : e.kind === 'adjust' ? t.correction : e.categoryId ? catName(e.categoryId) : entryTitle(d, { ...e, note: undefined }).title
      const v = e.kind === 'expense' || (e.kind === 'transfer' && e.pocket === 'study') ? -e.amount : e.amount
      font(9.5, false, SOFT); put(e.monthOnly ? showMonthShort(monthOf(e.date), t.locale) : showDay(e.date, t.locale), L, y)
      font(9.5); put(fit(e.note ? `${base}: ${e.note}` : base, 105), 50, y); put(amount(v), R, y, 'right'); y += 5.6
    }
    rule(y - 3); y += 2
    line(t.opening, money(balance(d, 'study', addDays(r.start, -1)))); line(t.closing, money(balance(d, 'study', r.end)))
  }

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) { doc.setPage(i); font(8, false, SOFT); put(t.page(i, pages), R, 288, 'right') }
  doc.setProperties({ title: `${clean(t.report)} ${r.start} - ${r.end}`, creator: 'Two Pockets' })
  return doc
}
