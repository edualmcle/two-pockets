import { useState } from 'react'
import type { Data, Entry, Pocket } from '../types'
import type { ScreenProps } from '../App'
import { effect, other } from '../calc'
import { monthOf, showDay, showMonth } from '../dates'
import { Money, Segmented, pocketName } from '../ui'

export const entryTitle = (d: Data, e: Entry) => {
  const base = e.kind === 'transfer' ? `Moved to ${pocketName[other(e.pocket)]}`
    : e.kind === 'adjust' ? 'Correction'
    : e.kind === 'invest' || e.kind === 'divest' ? `${e.kind === 'invest' ? 'Invested in' : 'Cashed out of'} ${d.holdings.find((h) => h.id === e.holdingId)?.name ?? 'an investment'}`
    : d.categories.find((c) => c.id === e.categoryId)?.name ?? 'No category'
  return { title: e.note || base, sub: e.note ? base : '' }
}

export const EntryRow = ({ data, entry, onOpen, view, showDate }: { data: Data; entry: Entry; onOpen: () => void; view?: Pocket; showDate?: boolean }) => {
  const { title, sub } = entryTitle(data, entry)
  const cents = effect(entry, view ?? entry.pocket)
  const when = entry.monthOnly ? (showDate ? showMonth(monthOf(entry.date)) : '') : showDay(entry.date)
  return (
    <li><button className="entry" data-pocket={entry.pocket} onClick={onOpen}>
      <i className="pin" /><span><strong>{title}</strong><small>{[pocketName[entry.pocket], sub, when].filter(Boolean).join(', ')}</small></span>
      <span className={cents > 0 ? 'in' : undefined}><Money cents={cents} sign /></span>
    </button></li>
  )
}

export const Activity = ({ data, add }: ScreenProps) => {
  const [pocket, setPocket] = useState<'both' | Pocket>('both')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(150)
  const q = query.trim().toLowerCase()
  const hits = data.entries
    .filter((e) => pocket === 'both' || e.pocket === pocket || e.kind === 'transfer')
    .filter((e) => !category || e.categoryId === category)
    .filter((e) => { const t = entryTitle(data, e); return !q || `${t.title} ${t.sub} ${(e.amount / 100).toFixed(2)}`.toLowerCase().includes(q) })
    .sort((a, b) => (a.date + a.createdAt < b.date + b.createdAt ? 1 : -1))
  const groups = new Map<string, Entry[]>()
  for (const e of hits.slice(0, limit)) groups.set(monthOf(e.date), [...(groups.get(monthOf(e.date)) ?? []), e])
  return (
    <>
      <header className="page-head"><h1>Activity</h1></header>
      <div className="filters">
        <Segmented label="Pocket" value={pocket} options={[['both', 'Both'], ['study', 'Study'], ['personal', 'Personal']]} onChange={(p) => { setPocket(p); setCategory('') }} />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {(['study', 'personal'] as const).filter((p) => pocket === 'both' || p === pocket).map((p) => <optgroup key={p} label={pocketName[p]}>{data.categories.filter((c) => c.pocket === p).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
        </select>
        <input type="search" aria-label="Search" placeholder="Search notes and amounts" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {hits.length === 0 && <p className="empty">{data.entries.length ? 'No entries match these filters.' : 'No entries yet. Add your first one with the plus button.'}</p>}
      {[...groups].map(([m, list]) => <section key={m}>
        <h2>{showMonth(m)}</h2>
        <ul className="rows">{list.map((e) => <EntryRow key={e.id} data={data} entry={e} view={pocket === 'both' ? undefined : pocket} onOpen={() => add(e)} />)}</ul>
      </section>)}
      {hits.length > limit && <button onClick={() => setLimit(limit + 150)}>Show older entries</button>}
    </>
  )
}
