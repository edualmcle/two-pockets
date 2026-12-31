import { useState } from 'react'
import type { Data, Entry, Kind, Pocket } from './types'
import { addDays, addMonths, today } from './dates'
import { amount, parseAmount } from './money'
import { uid } from './defaults'
import { frequent, nextFrom, other } from './calc'
import { update } from './store'
import { Dialog, Field, PocketTabs, Segmented, pocketName } from './ui'

export type EntrySeed = Partial<Entry> & { pocket: Pocket }

export const EntryDialog = ({ data, seed, onClose, notify }: { data: Data; seed: EntrySeed; onClose: () => void; notify: (m: string, undo?: () => void) => void }) => {
  const editing = seed.id ? data.entries.find((e) => e.id === seed.id) : undefined
  const [pocket, setPocket] = useState<Pocket>(seed.pocket)
  const [kind, setKind] = useState<Kind>(seed.kind ?? 'expense')
  const [text, setText] = useState(seed.amount === undefined ? '' : amount(seed.amount).replace(/'/g, ''))
  const [categoryId, setCategoryId] = useState(seed.categoryId)
  const [holdingId, setHoldingId] = useState(seed.holdingId ?? data.holdings[0]?.id ?? 'new')
  const [holdingName, setHoldingName] = useState('')
  const [note, setNote] = useState(seed.note ?? '')
  const [date, setDate] = useState(seed.date ?? today())
  const [repeat, setRepeat] = useState(0)
  const [auto, setAuto] = useState(true)
  const [error, setError] = useState('')
  const [count, setCount] = useState(0)

  const cents = parseAmount(text)
  const isSum = /[+*x×]|\d-/i.test(text)
  const investing = kind === 'invest' || kind === 'divest'
  const categories = data.categories.filter((c) => c.pocket === pocket && c.kind === kind)
  const shortcuts = !editing && kind === 'expense' && !text ? frequent(data, pocket) : []

  const switchPocket = (p: Pocket) => {
    setPocket(p); setCategoryId(undefined)
    if (p === 'study' && investing) setKind('expense')
  }
  const kinds: [Kind, string][] = kind === 'adjust'
    ? [['adjust', 'Correction']]
    : [['expense', 'Spent'], ['income', 'Received'], ...(pocket === 'personal' ? [['invest', 'Invested'], ['divest', 'Cashed out']] as [Kind, string][] : []), ['transfer', 'Moved']]

  const save = (again: boolean) => {
    if (cents === null || (kind === 'adjust' ? cents === 0 : cents <= 0)) return setError('Enter an amount, for example 12.50 or 2*3.90.')
    if ((kind === 'expense' || kind === 'income') && !categoryId) return setError('Pick a category.')
    if (investing && holdingId === 'new' && !holdingName.trim()) return setError('Name the investment.')
    let hid: string | undefined
    let holdings = data.holdings
    if (investing) {
      hid = holdingId
      if (holdingId === 'new') { hid = uid(); holdings = [...holdings, { id: hid, name: holdingName.trim(), values: [] }]; setHoldingId(hid) }
    }
    const entry: Entry = {
      id: editing?.id ?? uid(), date, pocket, kind, amount: cents, createdAt: editing?.createdAt ?? new Date().toISOString(),
      ...(categoryId && (kind === 'expense' || kind === 'income') ? { categoryId } : {}),
      ...(hid ? { holdingId: hid } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(editing?.monthOnly && editing.date === date ? { monthOnly: true } : {}),
    }
    update((d) => ({
      ...d, holdings,
      entries: editing ? d.entries.map((e) => (e.id === entry.id ? entry : e)) : [...d.entries, entry],
      recurring: repeat && kind !== 'transfer' && kind !== 'adjust' && kind !== 'divest'
        ? [...d.recurring, nextFrom({ id: uid(), auto: auto || undefined, pocket, kind, amount: cents, categoryId: entry.categoryId, holdingId: hid, note: entry.note, day: Number(date.slice(8)), everyMonths: repeat, next: addMonths(date, repeat) }, addDays(today(), 1))]
        : d.recurring,
    }))
    if (!again) { notify(editing ? 'Entry updated' : 'Entry saved'); return onClose() }
    setText(''); setNote(''); setCategoryId(undefined); setRepeat(0); setError(''); setCount(count + 1)
    document.getElementById('amount')?.focus()
  }

  return (
    <Dialog title={editing ? 'Edit entry' : 'Add entry'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save(false) }} data-pocket={pocket}>
        <PocketTabs value={pocket} onChange={switchPocket} />
        <Segmented label="What happened" value={kind} options={kinds} onChange={(k) => { setKind(k); setCategoryId(undefined) }} />
        <div className="amount-row">
          <label htmlFor="amount">{data.settings.currency}</label>
          <input id="amount" data-focus autoComplete="off" inputMode="decimal" placeholder="0.00" aria-label="Amount" value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
          {isSum && cents !== null && <output>= {amount(cents)}</output>}
        </div>
        {shortcuts.length > 0 && <div className="shortcuts"><span>Your usuals</span>{shortcuts.map((s) => (
          <button key={s.id} type="button" className="chip usual" onClick={() => { setText(amount(s.amount).replace(/'/g, '')); setCategoryId(s.categoryId); setNote(s.note ?? '') }}>{s.note || data.categories.find((c) => c.id === s.categoryId)?.name || 'Entry'} {amount(s.amount)}</button>
        ))}</div>}
        {kind === 'transfer' && <p className="hint">Moves money from {pocketName[pocket]} to {pocketName[other(pocket)]}. It counts as neither spending nor income.</p>}
        {categories.length > 0 && <div className="chips" role="group" aria-label="Category"><span>Category</span>{categories.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={c.id === categoryId} onClick={() => { setCategoryId(c.id); setError('') }}>{c.name}</button>)}</div>}
        {investing && <div className="row">
          <Field label="Investment"><select value={holdingId} onChange={(e) => setHoldingId(e.target.value)}>{data.holdings.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}<option value="new">New investment…</option></select></Field>
          {holdingId === 'new' && <Field label="Name"><input value={holdingName} onChange={(e) => setHoldingName(e.target.value)} placeholder="Index fund" /></Field>}
        </div>}
        <div className="row">
          <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
          <Field label="Date"><input type="date" required value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
        </div>
        {!editing && ['expense', 'income', 'invest'].includes(kind) && <Field label="Repeats"><select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}><option value={0}>Just this once</option><option value={1}>Every month</option><option value={3}>Every 3 months</option><option value={6}>Every 6 months</option><option value={12}>Every year</option></select></Field>}
        {repeat > 0 && <label className="check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Add it automatically each time</label>}
        <p className="error" role="alert">{error}</p>
        <footer>
          {editing && <button type="button" className="danger" onClick={() => { update((d) => ({ ...d, entries: d.entries.filter((e) => e.id !== editing.id) })); notify('Entry deleted', () => update((d) => ({ ...d, entries: [...d.entries, editing] }))); onClose() }}>Delete</button>}
          {!editing && <button type="button" onClick={() => save(true)}>Save and add another{count > 0 ? ` (${count})` : ''}</button>}
          <button className="primary">Save</button>
        </footer>
      </form>
    </Dialog>
  )
}
