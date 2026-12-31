import { useState } from 'react'
import type { Pocket } from '../types'
import type { ScreenProps } from '../App'
import { byCategory, byMonth, pace, summarize } from '../calc'
import { showDate, showMonth, today } from '../dates'
import { amount } from '../money'
import { BalanceLine, MonthBars } from '../charts'
import { Icon, LensPicker, Money, PocketTabs, defaultLens, lensRange } from '../ui'

export const Insights = ({ data, report }: ScreenProps) => {
  const [pocket, setPocket] = useState<Pocket>('study')
  const [lens, setLens] = useState(() => defaultLens(data))
  const full = lensRange(data, lens)
  const now = today()
  // Months that have not happened yet would only add empty bars.
  const r = { start: full.start, end: full.end > now && full.start <= now ? now : full.end }
  const s = summarize(data, pocket, r)
  const months = byMonth(data, pocket, r)
  const cats = byCategory(data, pocket, r)
  const usual = pace(data, pocket)
  const c = data.settings.currency
  const active = data.entries.some((e) => e.date >= r.start && e.date <= r.end && (e.pocket === pocket || e.kind === 'transfer'))
  return (
    <>
      <header className="page-head"><h1>Insights</h1><button onClick={report}><Icon name="share" size={18} />Report</button></header>
      <div className="filters"><PocketTabs value={pocket} onChange={setPocket} /><LensPicker data={data} lens={lens} onChange={setLens} /></div>
      <p className="range">{showDate(r.start)} to {showDate(r.end)}</p>
      {!active ? <p className="empty">Nothing was logged in this period. Pick another one above.</p> : <div data-pocket={pocket}>
        <dl className="stats">
          <div><dt>Started with</dt><dd><Money cents={s.opening} /></dd></div>
          <div><dt>Received</dt><dd><Money cents={s.income} /></dd></div>
          <div><dt>Spent</dt><dd><Money cents={s.spent} /></dd></div>
          {s.invested !== 0 && <div><dt>Invested</dt><dd><Money cents={s.invested} /></dd></div>}
          {s.moved !== 0 && <div><dt>Moved between pockets</dt><dd><Money cents={s.moved} sign /></dd></div>}
          {s.adjusted !== 0 && <div><dt>Corrections</dt><dd><Money cents={s.adjusted} sign /></dd></div>}
          <div><dt>Left at the end</dt><dd><Money cents={s.closing} /></dd></div>
        </dl>
        <div className="split">
          <section><h2>Spent per month</h2><MonthBars pocket={pocket} currency={c} average={usual.monthly} rows={months.map((m) => ({ month: m.month, value: m.spent }))} /></section>
          <section><h2>Where it went</h2>
            {cats.length ? <ul className="bars">{cats.map((x) => <li key={x.id}>
              <span>{x.category?.name ?? 'No category'}{x.category?.oneOff && <em>one-off</em>}</span><b>{amount(x.total)}</b><small>{Math.round((x.total / s.spent) * 100)}%</small>
              <div><i style={{ width: `${Math.max(0, (x.total / cats[0].total) * 100)}%` }} /></div>
            </li>)}</ul> : <p className="empty">No spending in this period.</p>}
          </section>
        </div>
        {months.length > 1 && <section><h2>Balance at month end</h2><BalanceLine pocket={pocket} currency={c} rows={months.map((m) => ({ month: m.month, value: m.closing }))} /></section>}
        <section><h2>Month by month</h2>
          <div className="scroll"><table><thead><tr><th>Month</th><th>Received</th><th>Spent</th>{pocket === 'personal' && <th>Invested</th>}<th>Left</th></tr></thead>
            <tbody>{[...months].reverse().map((m) => <tr key={m.month}><th scope="row">{showMonth(m.month)}</th><td>{amount(m.income)}</td><td>{amount(m.spent)}</td>{pocket === 'personal' && <td>{amount(m.invested)}</td>}<td>{amount(m.closing)}</td></tr>)}</tbody></table></div>
        </section>
      </div>}
    </>
  )
}
