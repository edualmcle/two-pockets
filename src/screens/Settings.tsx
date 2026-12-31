import { useState } from 'react'
import type { Data, Pocket } from '../types'
import { readBackup, type ScreenProps } from '../App'
import { eraseDevice, onMac, setData, update, useSync } from '../store'
import { SyncSection } from '../Sync'
import { uid } from '../defaults'
import { showDate, today } from '../dates'
import { backup, csv } from '../download'
import { Field, Icon, Money, nextCycleDates, pocketName } from '../ui'

export const Settings = ({ data, notify }: ScreenProps) => {
  const [error, setError] = useState('')
  const synced = useSync().state !== 'off'
  const settings = (s: Partial<Data['settings']>) => update((d) => ({ ...d, settings: { ...d.settings, ...s } }))
  const cycle = (id: string, p: object) => update((d) => ({ ...d, cycles: d.cycles.map((c) => (c.id === id ? { ...c, ...p } : c)) }))
  const every = (n: number) => (n === 1 ? 'every month' : n === 12 ? 'every year' : `every ${n} months`)
  return (
    <>
      <header className="page-head"><h1>Settings</h1></header>
      <SyncSection />
      <section><h2>Cycles</h2>
        <p className="hint">A cycle is any stretch of time you want to look at: a semester, a summer, an exchange. Entries fall into it by date, so you can change the dates whenever you like.</p>
        <ul className="edit-rows cycles">{data.cycles.map((c) => <li key={c.id}>
          <input aria-label="Cycle name" value={c.name} onChange={(e) => cycle(c.id, { name: e.target.value })} />
          <input type="date" aria-label="Starts" value={c.start} max={c.end} onChange={(e) => e.target.value && cycle(c.id, { start: e.target.value })} />
          <input type="date" aria-label="Ends" value={c.end} min={c.start} onChange={(e) => e.target.value && cycle(c.id, { end: e.target.value })} />
          <button className="icon-button" aria-label={`Remove ${c.name}`} onClick={() => update((d) => ({ ...d, cycles: d.cycles.filter((x) => x.id !== c.id) }))}><Icon name="close" size={18} /></button></li>)}</ul>
        <button onClick={() => update((d) => ({ ...d, cycles: [...d.cycles, { id: uid(), name: `Cycle ${d.cycles.length + 1}`, ...nextCycleDates(d) }] }))}>Add a cycle</button>
      </section>
      <section><h2>Repeating entries</h2>
        {data.recurring.length ? <ul className="rows">{data.recurring.map((r) => <li key={r.id} className="due" data-pocket={r.pocket}><i className="pin" /><div><strong>{r.note || data.categories.find((c) => c.id === r.categoryId)?.name || data.holdings.find((h) => h.id === r.holdingId)?.name}</strong><small>{pocketName[r.pocket]}, {every(r.everyMonths)}, next {showDate(r.next)}</small></div><Money cents={r.amount} />
          <button onClick={() => update((d) => ({ ...d, recurring: d.recurring.filter((x) => x.id !== r.id) }))}>Stop</button></li>)}</ul>
          : <p className="hint">Rent, phone, subscriptions: choose “Repeats” when you add an entry, and the app reminds you each time it is due.</p>}
      </section>
      <div className="split">{(['study', 'personal'] as const).map((p) => <Categories key={p} data={data} pocket={p} />)}</div>
      <section><h2>About you</h2>
        <div className="row">
          <Field label="Your name" hint="Shown on the report."><input value={data.settings.name} onChange={(e) => settings({ name: e.target.value })} /></Field>
          <Field label="Currency"><input value={data.settings.currency} maxLength={4} onChange={(e) => settings({ currency: e.target.value.toUpperCase() })} /></Field>
        </div>
      </section>
      <section><h2>Your data</h2>
        <p className="hint">{onMac() ? 'Everything is stored in the data folder next to the app on this Mac, with a daily copy for the last 30 days.' : synced ? 'This browser keeps a copy, and the full data is in your private repository.' : 'Everything is stored in this browser on this device. Clearing the browser’s data deletes it, so download a backup regularly or turn on syncing.'} {data.settings.lastBackup ? `Last backup: ${showDate(data.settings.lastBackup)}.` : 'No backup yet.'}</p>
        <div className="buttons">
          <button className="primary" onClick={() => { backup(data); settings({ lastBackup: today() }) }}>Download backup</button>
          <label className="button">Load backup<input type="file" accept=".json,application/json" className="visually-hidden" onChange={async (e) => {
            const input = e.target, f = input.files?.[0]
            if (!f) return
            try {
              const next = await readBackup(f)
              if (confirm(`Replace what is in the app now (${data.entries.length} entries) with this backup (${next.entries.length} entries)?${synced ? ' This also changes your other devices.' : ''}`)) { setData(next); notify('Backup loaded') }
              setError('')
            } catch (x) { setError(x instanceof SyntaxError ? 'This file is not a Two Pockets backup.' : (x as Error).message) }
            input.value = ''
          }} /></label>
          <button onClick={() => csv(data)}>Export to spreadsheet (CSV)</button>
          {!(onMac() && synced) && <button className="danger" onClick={() => { if (confirm(synced ? 'Remove your data from this browser and stop syncing here? The copy in your private repository stays.' : 'Delete everything in this app on this device? This cannot be undone unless you have a backup.')) eraseDevice() }}>{synced ? 'Remove from this browser' : 'Delete everything'}</button>}
        </div>
        <p className="error" role="alert">{error}</p>
      </section>
    </>
  )
}

const Categories = ({ data, pocket }: { data: Data; pocket: Pocket }) => {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const edit = (id: string, p: object) => update((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...p } : c)) }))
  return (
    <section data-pocket={pocket}><h2>{pocketName[pocket]} categories</h2>
      <ul className="edit-rows">{data.categories.filter((c) => c.pocket === pocket).map((c) => {
        const used = data.entries.some((e) => e.categoryId === c.id) || data.recurring.some((r) => r.categoryId === c.id)
        return <li key={c.id}><input aria-label="Category name" value={c.name} onChange={(e) => edit(c.id, { name: e.target.value })} />
          {c.kind === 'expense' ? <label className="check"><input type="checkbox" checked={!!c.oneOff} onChange={(e) => edit(c.id, { oneOff: e.target.checked || undefined })} />One-off</label> : <small>income</small>}
          <button className="icon-button" disabled={used} title={used ? 'In use, so it cannot be removed' : undefined} aria-label={`Remove ${c.name}`} onClick={() => update((d) => { const { [c.id]: _, ...overrides } = d.plan.overrides; return { ...d, plan: { ...d.plan, overrides }, categories: d.categories.filter((x) => x.id !== c.id) } })}><Icon name="close" size={18} /></button></li>
      })}</ul>
      <form className="add-line" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; update((d) => ({ ...d, categories: [...d.categories, { id: uid(), name: name.trim(), pocket, kind }] })); setName('') }}>
        <input aria-label="New category" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} />
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as 'expense')}><option value="expense">Spending</option><option value="income">Income</option></select>
        <button>Add</button>
      </form>
    </section>
  )
}
