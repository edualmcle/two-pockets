import { useState } from 'react'
import type { Data, Pocket, Recurring } from '../types'
import type { ScreenProps } from '../App'
import { nextFrom, repeatMode, setRepeatMode, sum, type RepeatMode } from '../calc'
import { showDate, today } from '../dates'
import { uid } from '../defaults'
import { amount, parseAmount } from '../money'
import { update } from '../store'
import { Dialog, Field, Money, PocketTabs, Segmented, pocketName } from '../ui'

export const every = (n: number) => (n === 1 ? 'every month' : n === 12 ? 'every year' : `every ${n} months`)
export const repeatName = (d: Data, r: Recurring) => r.note || d.categories.find((c) => c.id === r.categoryId)?.name || d.holdings.find((h) => h.id === r.holdingId)?.name || 'Repeating entry'
const modes: [RepeatMode, string, string][] = [
  ['auto', 'Automatic', 'Added on its date without asking. If the app was closed that day, it is added when you next open it.'],
  ['ask', 'Remind me', 'Shown under “Due now” on Home, and added when you confirm.'],
  ['paused', 'Paused', 'Nothing happens until you turn it on again. Missed dates are left out.'],
]
const change = (id: string, fn: (r: Recurring) => Recurring) => update((d) => ({ ...d, recurring: d.recurring.map((r) => (r.id === id ? fn(r) : r)) }))
const remove = (r: Recurring, name: string, notify: ScreenProps['notify']) => {
  update((d) => ({ ...d, recurring: d.recurring.filter((x) => x.id !== r.id) }))
  notify(`${name} deleted`, () => update((d) => ({ ...d, recurring: [...d.recurring, r] })))
}

export const Repeating = ({ data, notify }: ScreenProps) => {
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null)
  return <>
    <header className="page-head"><h1>Repeating entries</h1><button className="primary" onClick={() => setEditing('new')}>New repeating entry</button></header>
    <p className="hint">Rent, phone, subscriptions, pay, monthly investing. Choose for each one whether the app adds it by itself, reminds you, or leaves it out.</p>
    {!data.recurring.length && <p className="empty">Nothing repeats yet.</p>}
    {(['study', 'personal'] as const).map((p) => {
      const list = data.recurring.filter((r) => r.pocket === p).sort((a, b) => Number(!!a.paused) - Number(!!b.paused) || (a.next < b.next ? -1 : a.next > b.next ? 1 : b.amount - a.amount))
      const out = sum(list.filter((r) => !r.paused && r.kind !== 'income').map((r) => r.amount / r.everyMonths))
      return list.length > 0 && <section key={p} data-pocket={p}>
        <div className="section-head"><h2>{pocketName[p]}</h2>{out > 0 && <span className="hint">About <Money cents={Math.round(out)} /> out each month</span>}</div>
        <ul className="rows">{list.map((r) => <li key={r.id} className="repeat" data-paused={!!r.paused || undefined}>
          <button className="entry" onClick={() => setEditing(r)}><i className="pin" /><span><strong>{repeatName(data, r)}</strong><small>{r.paused ? `Paused, was ${every(r.everyMonths)}` : `${r.kind === 'income' ? 'Income, ' : r.kind === 'invest' ? 'Investment, ' : ''}${every(r.everyMonths)}, next ${showDate(r.next)}`}</small></span><Money cents={r.kind === 'income' ? r.amount : -r.amount} sign /></button>
          <div className="repeat-tools"><select aria-label={`How to log ${repeatName(data, r)}`} value={repeatMode(r)} onChange={(e) => change(r.id, (x) => setRepeatMode(x, e.target.value as RepeatMode))}>{modes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
            <button className="danger" aria-label={`Delete ${repeatName(data, r)}`} onClick={() => remove(r, repeatName(data, r), notify)}>Delete</button></div>
        </li>)}</ul>
      </section>
    })}
    {data.recurring.length > 0 && <p className="hint">Open one to change its amount, date or category. Changing or deleting one leaves the entries it already added.</p>}
    {editing && <RepeatDialog data={data} item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} notify={notify} />}
  </>
}

const RepeatDialog = ({ data, item, onClose, notify }: { data: Data; item?: Recurring; onClose: () => void; notify: ScreenProps['notify'] }) => {
  const now = today()
  const [pocket, setPocket] = useState<Pocket>(item?.pocket ?? 'study')
  const [kind, setKind] = useState<Recurring['kind']>(item?.kind ?? 'expense')
  const [text, setText] = useState(item ? amount(item.amount).replace(/'/g, '') : '')
  const [categoryId, setCategoryId] = useState(item?.categoryId)
  const [holdingId, setHoldingId] = useState(item?.holdingId ?? data.holdings[0]?.id ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [next, setNext] = useState(item?.paused ? nextFrom(item, now).next : item?.next ?? now)
  const [months, setMonths] = useState(item?.everyMonths ?? 1)
  const [mode, setMode] = useState<RepeatMode>(item ? repeatMode(item) : 'auto')
  const [error, setError] = useState('')
  const cents = parseAmount(text)
  const earliest = item && item.next < now ? item.next : now
  const kinds: [Recurring['kind'], string][] = [['expense', 'Spent'], ['income', 'Received'], ...(pocket === 'personal' && data.holdings.length ? [['invest', 'Invested']] as [Recurring['kind'], string][] : [])]
  const submit = () => {
    if (cents === null || cents <= 0) return setError('Enter an amount, for example 12.50.')
    if (kind !== 'invest' && !categoryId) return setError('Pick a category.')
    if (!next || next < earliest) return setError('The next date cannot be in the past.')
    const shown = item?.paused ? nextFrom(item, now).next : item?.next
    const r = setRepeatMode({
      ...item, id: item?.id ?? uid(), pocket, kind, amount: cents, everyMonths: months, next,
      // The 31st stays the 31st, although it was moved to the 30th in a short month.
      day: item && next === shown ? item.day : Number(next.slice(8)),
      categoryId: kind === 'invest' ? undefined : categoryId, holdingId: kind === 'invest' ? holdingId : undefined, note: note.trim() || undefined,
    }, mode)
    update((d) => ({ ...d, recurring: item ? d.recurring.map((x) => (x.id === r.id ? r : x)) : [...d.recurring, r] }))
    notify('Saved'); onClose()
  }
  return <Dialog title={item ? 'Edit repeating entry' : 'New repeating entry'} onClose={onClose}>
    <form data-pocket={pocket} noValidate onInput={() => setError('')} onSubmit={(e) => { e.preventDefault(); submit() }}>
      <PocketTabs value={pocket} onChange={(p) => { setPocket(p); setCategoryId(undefined); if (p === 'study' && kind === 'invest') setKind('expense') }} />
      <Segmented label="What happens" value={kind} options={kinds} onChange={(k) => { setKind(k); setCategoryId(undefined) }} />
      <div className="amount-row"><label htmlFor="amount">{data.settings.currency}</label><input id="amount" data-focus autoComplete="off" inputMode="decimal" placeholder="0.00" value={text} onChange={(e) => setText(e.target.value)} /></div>
      {kind === 'invest' ? <Field label="Investment"><select value={holdingId} onChange={(e) => setHoldingId(e.target.value)}>{data.holdings.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field>
        : <div className="chips" role="group" aria-label="Category"><span>Category</span>{data.categories.filter((c) => c.pocket === pocket && c.kind === kind).map((c) => <button key={c.id} type="button" className="chip" aria-pressed={c.id === categoryId} onClick={() => { setCategoryId(c.id); setError('') }}>{c.name}</button>)}</div>}
      <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, for example the name of the company" /></Field>
      <div className="row">
        <Field label="Next date"><input type="date" min={earliest} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Repeats"><select value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[...new Set([1, 2, 3, 6, 12, months])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{every(n)[0].toUpperCase() + every(n).slice(1)}</option>)}</select></Field>
      </div>
      <fieldset className="options"><legend>When it is due</legend>
        {modes.map(([id, label, hint]) => <label key={id}><input type="radio" name="mode" checked={mode === id} onChange={() => setMode(id)} /><span>{label}<small>{hint}</small></span></label>)}
      </fieldset>
      <p className="error" role="alert">{error}</p>
      <footer>
        {item && <button type="button" className="danger" onClick={() => {
          remove(item, repeatName(data, item), notify); onClose()
        }}>Delete</button>}
        <button className="primary">Save</button>
      </footer>
    </form>
  </Dialog>
}
