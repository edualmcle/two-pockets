import { describe, expect, it } from 'vitest'
import type { Data, Holding } from './types'
import { emptyData } from './defaults'
import { holdingState } from './calc'
import { merge } from './merge'
import { factsheetLink, htmlDoc, isIsin, pdfDoc, readDoc, readNumber, textDoc, type PdfItem } from './reader'
import { applyFound, doubt } from './source'

const NOW = '2030-06-20', ID = 'US0378331005', OTHER = 'CH0038863350'
const html = (s: string) => readDoc(htmlDoc(s, 'https://bank.example/fund'), NOW)

describe('reading numbers and ids', () => {
  it('reads the usual ways of writing numbers', () => {
    expect(["1'234.50", '1.234,50', '1,234.50', '127,08', '1,234', '1 234,5', '12.3456', 'abc', '7.4%'].map(readNumber)).toEqual([1234.5, 1234.5, 1234.5, 127.08, 1234, 1234.5, 12.3456, null, null])
  })
  it('checks the ISIN checksum', () => { expect(isIsin(ID)).toBe(true); expect(isIsin('US0378331006')).toBe(false) })
})

describe('reading a page', () => {
  it('takes the current price, not the high, the low, the performance or the size of the fund', () => {
    const f = html(`<title>Fund A</title><p>${ID}</p><div>Year-high NAV</div><b>CHF 130.00</b><div>NAV</div><div>CHF 110.50</div><small>18/06/2030</small>
      <div>Year-low NAV</div><b>CHF 90.00</b><i>02/01/2030</i><div>Performance</div>7.40%<div>Fund's assets</div>CHF 165'695'153
      <table><tr><td>CHF 100.00<br>31/12/2029<td>CHF 110.50<br>18/06/2030<td>10.5</tr></table>
      <table><tr><th>Date<th>NAV</tr><tr><td>18/06/2030</td><td>CHF 110.50</td></tr><tr><td>17/06/2030</td><td>CHF 110.00</td></tr><tr><td>13/06/2030</td><td>CHF 109.00</td></tr></table>
      <table><tr><td>21/04/2030<td>CHF<td>1.4000</tr><tr><td>30/04/2029<td>CHF<td>1.5000</tr></table>`)
    expect(f).toMatchObject({ name: 'Fund A', isin: ID, currency: 'CHF', price: 110.5, date: '2030-06-18' })
    expect(f!.prices).toEqual({ '2030-06-18': 110.5, '2030-06-17': 110, '2030-06-13': 109 })
  })
  it('survives a new layout, language and way of writing dates', () => {
    expect(html(`<section><span>Inventarwert (EUR)</span><span>18.06.2030</span><span>1.110,50</span></section>`)).toMatchObject({ price: 1110.5, date: '2030-06-18', currency: 'EUR' })
    expect(html(`<p>Valeur nette d&#39;inventaire : 110,50 CHF</p><p>au 18 juin 2030</p>`)).toMatchObject({ price: 110.5, date: '2030-06-18' })
    expect(html(`<p>Last price</p><p>$110.50</p><p>As of 06/18/2030</p>`)).toMatchObject({ price: 110.5, date: '2030-06-18', currency: 'USD' })
  })
  it('reads the daily prices behind a chart', () => {
    const f = html(`<div>NAV</div><div>CHF 110.50</div><div>18/06/2030</div><div data-chart="{&quot;1&quot;:[&quot;14\\/06\\/2030&quot;,100,&quot;&lt;b&gt;14\\/06\\/2030&lt;\\/b&gt;&lt;br \\/&gt;NAV:109.64&quot;],&quot;2&quot;:[&quot;17\\/06\\/2030&quot;,100.8107,&quot;&lt;b&gt;17\\/06\\/2030&lt;\\/b&gt;&lt;br \\/&gt;NAV:110.61&quot;],&quot;3&quot;:[&quot;18\\/06\\/2030&quot;,101,&quot;&lt;b&gt;18\\/06\\/2030&lt;\\/b&gt;NAV:110.5&quot;]}"></div>`)
    expect(f!.prices).toEqual({ '2030-06-14': 109.64, '2030-06-17': 110.61, '2030-06-18': 110.5 })
  })
  it('finds nothing where there is no price, and refuses dates in the future', () => {
    expect(html('<p>NAV</p><p>Read more</p><p>Launch price</p><p>CHF 100.00</p>')).toBeNull()
    expect(html('<p>NAV</p><p>CHF 110.50</p><p>18/06/2031</p>')).toBeNull()
  })
  it('finds embedded pages and the English factsheet', () => {
    const d = htmlDoc('<iframe src="/x?a=1&amp;b=2"></iframe><!--<iframe src="https://no.example"></iframe>--><a href="/fs_fr_1.pdf">1</a><a href="/fs_en-gb_1.pdf">1</a><a href="/prospectus_en.pdf">p</a>', 'https://bank.example/a/')
    expect(d.frames).toEqual(['https://bank.example/x?a=1&b=2'])
    expect(factsheetLink(d)).toBe('https://bank.example/fs_en-gb_1.pdf')
  })
  it('reads a CSV', () => {
    expect(readDoc(textDoc('Date;NAV\n2030-06-14;109.00\n2030-06-17;110.00\n2030-06-18;110.50'), NOW, false)).toMatchObject({ price: 110.5, date: '2030-06-18' })
  })
})

describe('reading a factsheet', () => {
  const row = (y: number, ...cells: [number, string][]): PdfItem[] => cells.map(([x, text]) => ({ x, y, text, width: text.length * 4 }))
  const sheet = (total: string) => pdfDoc([[...row(800, [30, 'Fund A']), ...row(790, [30, 'Data as of 31.05.2030']), ...row(700, [30, 'NAV'], [130, 'CHF 108.00'])],
    [...row(800, [30, 'Asset allocation (%)']), ...row(790, [300, 'Other']), ...row(780, [30, 'Zone'], [100, 'Short term'], [170, 'Bonds'], [230, 'Equities'], [300, 'investm.'], [360, 'Total']),
      ...row(770, [30, 'Switzerland'], [110, '4.00'], [170, '20.00'], [235, '60.00'], [300, '6.00'], [360, '90.00']), ...row(760, [30, 'Total'], [110, '4.00'], [170, '20.00'], [235, total], [300, '6.00'], [360, '100.00'])]])
  it('reads the price, its date and the mix', () => {
    expect(readDoc(sheet('70.00'), NOW, false)).toMatchObject({ price: 108, date: '2030-05-31', mix: [{ label: 'Shares', percent: 70 }, { label: 'Bonds', percent: 20 }, { label: 'Other investments', percent: 6 }, { label: 'Cash', percent: 4 }] })
  })
  it('drops a mix that does not add up', () => { expect(readDoc(sheet('50.00'), NOW, false)!.mix).toBeUndefined() })
})

describe('using the prices', () => {
  const h: Holding = { id: 'h', name: 'Fund', prior: 10000, values: [], track: 'link', isin: ID, prices: { '2030-01-02': 100, '2030-02-01': 110, '2030-03-01': 121 } }
  const pay = (date: string, amount: number) => ({ id: date, date, pocket: 'personal' as const, kind: 'invest' as const, amount, holdingId: 'h', createdAt: date + 'T10:00' })
  const data = (x: Partial<Holding> = {}): Data => ({ ...emptyData(), holdings: [{ ...h, ...x }], entries: [pay('2030-01-02', 10000), pay('2030-02-01', 11000)] })
  const at = (d: Data, day?: string) => holdingState(d, d.holdings[0], day).value
  it('lets every payment grow from its own day', () => {
    expect(at(data(), '2030-01-31')).toBe(20000)
    expect(at(data(), '2030-02-15')).toBe(33000)
    expect(at(data())).toBe(36300)
  })
  it('carries on from a value entered by hand', () => {
    const values = [{ date: '2030-02-10', at: '2030-02-10T10:00', value: 30000, price: 110 }]
    expect(at(data({ values }))).toBe(33000)
  })
  it('ignores prices when updating by hand', () => { expect(at(data({ track: undefined }))).toBe(31000) })

  const found = (x: object) => ({ price: 122, date: '2030-03-02', prices: { '2029-12-31': 99, '2030-03-02': 122 }, isin: ID, isins: [ID], ...x })
  it('refuses another investment, another currency and a sudden jump', () => {
    expect(doubt(h, found({}))).toBeNull()
    expect(doubt(h, found({ isin: OTHER, isins: [OTHER] }))).toContain('another investment')
    expect(doubt(h, found({ isin: undefined, isins: [] }))).toContain('not mentioned')
    expect(doubt({ ...h, priceCurrency: 'CHF' }, found({ currency: 'EUR' }))).toContain('EUR')
    expect(doubt(h, found({ price: 12.2 }))).toContain('jump')
  })
  it('keeps a mix typed by hand and replaces one that was read', () => {
    const mix = [{ label: 'Shares', percent: 100 }], old = [{ label: 'Bonds', percent: 100 }]
    expect(applyFound(data(), { ...h, mix: old }, found({ mix, mixFrom: 'new' })).mix).toBe(old)
    expect(applyFound(data(), { ...h, mix: old, mixFrom: 'old' }, found({ mix, mixFrom: 'new' })).mix).toBe(mix)
  })
  it('keeps new prices from one device and an edit from another', () => {
    const base = data()
    const mac = { ...base, holdings: [{ ...h, prices: { ...h.prices, '2030-03-02': 122 }, u: '2' }] }
    const phone = { ...base, holdings: [{ ...h, note: 'Hello', u: '3' }] }
    for (const m of [merge(base, mac, phone), merge(base, phone, mac)]) expect(m.holdings[0]).toMatchObject({ note: 'Hello', prices: { '2030-03-02': 122 } })
  })
})
