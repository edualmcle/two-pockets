import { useState } from 'react'
import type { Holding } from '../types'
import type { ScreenProps } from '../App'
import { holdingState, sum } from '../calc'
import { showDate, today } from '../dates'
import { parseAmount } from '../money'
import { update } from '../store'
import { AmountField, Dialog, Field, Money } from '../ui'

export const Invest = ({ data, add, notify }: ScreenProps) => {
  const [open, setOpen] = useState<Holding | null>(null)
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [prior, setPrior] = useState<number | null>(null)
  const rows = data.holdings.map((h) => ({ h, ...holdingState(data, h) }))
  const value = sum(rows.map((r) => r.value)), put = sum(rows.map((r) => r.contributed))
  const used = open && data.entries.some((e) => e.holdingId === open.id)
  const cents = parseAmount(text)
  return (
    <div data-pocket="personal">
      <header className="page-head"><h1>Invest</h1>{rows.length > 0 && <button onClick={() => add({ pocket: 'personal', kind: 'invest' })}>Log investment</button>}</header>
      {rows.length === 0 ? <div className="empty"><p>Money you invest leaves your personal cash but still belongs to you, so it is tracked here and not as spending.</p><button className="primary" onClick={() => add({ pocket: 'personal', kind: 'invest' })}>Log your first investment</button></div> : <>
        <dl className="stats">
          <div><dt>Worth now</dt><dd><Money cents={value} /></dd></div>
          <div><dt>You put in</dt><dd><Money cents={put} /></dd></div>
          <div><dt>Gain or loss</dt><dd><Money cents={value - put} sign />{put > 0 && <small> {(((value - put) / put) * 100).toFixed(1)}%</small>}</dd></div>
        </dl>
        <section><h2>Your investments</h2>
          <ul className="rows">{rows.map(({ h, value, contributed, updated }) => <li key={h.id} className="due">
            <i className="pin" /><div><strong>{h.name}</strong><small>{updated ? `Value checked ${showDate(updated)}` : 'Value not updated yet, showing what you put in'}</small></div>
            <div className="right"><Money cents={value} /><small><Money cents={value - contributed} sign /></small></div>
            <button onClick={() => { setOpen(h); setName(h.name); setPrior(h.prior ?? null); setText('') }}>Update</button></li>)}</ul>
          <p className="hint">Prices are not fetched. Look up the current value in your bank or broker app and enter it here now and then.</p>
        </section></>}
      {open && <Dialog title="Update investment" onClose={() => setOpen(null)}>
        <form onSubmit={(e) => {
          e.preventDefault()
          if (text.trim() && (cents === null || cents < 0)) return
          update((d) => ({ ...d, holdings: d.holdings.map((h) => (h.id === open.id ? { ...h, name: name.trim() || h.name, prior: prior ?? undefined, values: text.trim() ? [...h.values, { date: today(), at: new Date().toISOString(), value: cents! }] : h.values } : h)) }))
          notify('Investment updated'); setOpen(null)
        }}>
          <Field label="Worth today" hint="Include everything you have put in so far."><input data-focus inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="0.00" /></Field>
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Put in before using this app" hint="Counts towards what you put in, without changing your cash."><AmountField label="Put in before using this app" value={prior} onCommit={setPrior} /></Field>
          <p className="error" role="alert">{text.trim() && cents === null ? 'Enter an amount, for example 1250.00.' : ''}</p>
          <footer>{!used && <button type="button" className="danger" onClick={() => { update((d) => ({ ...d, holdings: d.holdings.filter((h) => h.id !== open.id), recurring: d.recurring.filter((r) => r.holdingId !== open.id) })); setOpen(null) }}>Delete</button>}<button className="primary">Save</button></footer>
        </form>
      </Dialog>}
    </div>
  )
}
