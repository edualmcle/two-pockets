import { useState, useSyncExternalStore } from 'react'
import type { Data, Holding, HoldingType } from '../types'
import type { ScreenProps } from '../App'
import { SourceDialog, safeLink, showPrice } from '../SourceDialog'
import { checkLink, getChecks, subscribeChecks } from '../source'
import { groupHoldings, holdingHistory, holdingState, holdingTypes, monthlyInto, priceOn, sum } from '../calc'
import { addDays, showDate, showDay, showMonth, monthOf, today } from '../dates'
import { uid } from '../defaults'
import { amount, parseAmount } from '../money'
import { onMac, update } from '../store'
import { BalanceLine } from '../charts'
import { AmountField, Dialog, Field, Icon, Money, Segmented } from '../ui'

const describe = (h: Holding) => [h.type && holdingTypes[h.type], h.place && `at ${h.place}`].filter(Boolean).join(' ')
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '')
const Gain = ({ value, put }: { value: number; put: number }) => <><Money cents={value - put} sign />{put > 0 && <small> {(((value - put) / put) * 100).toFixed(1)}%</small>}</>

export const Invest = (props: ScreenProps) => {
  const { data } = props
  const [selected, setSelected] = useState('')
  const [editing, setEditing] = useState<Holding | 'new' | null>(null)
  const holding = data.holdings.find((h) => h.id === selected)
  return (
    <div data-pocket="personal">
      {holding ? <Detail {...props} holding={holding} back={() => setSelected('')} edit={() => setEditing(holding)} />
        : <Overview {...props} open={(id) => { setSelected(id); scrollTo(0, 0) }} create={() => setEditing('new')} />}
      {editing && <EditDialog data={data} holding={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={(id) => { setSelected(id); props.notify('Investment saved') }} />}
    </div>
  )
}

const Overview = ({ data, add, open, create }: ScreenProps & { open: (id: string) => void; create: () => void }) => {
  const [by, setBy] = useState<'name' | 'type' | 'place'>('name')
  const rows = data.holdings.map((h) => ({ h, ...holdingState(data, h), monthly: monthlyInto(data, h) })).sort((a, b) => b.value - a.value)
  const value = sum(rows.map((r) => r.value)), put = sum(rows.map((r) => r.contributed)), monthly = sum(rows.map((r) => r.monthly))
  const groups = groupHoldings(data, by)
  if (!rows.length) return <>
    <header className="page-head"><h1>Invest</h1></header>
    <div className="empty"><p>Money you invest leaves your personal cash but still belongs to you, so it is tracked here and not as spending. Add each fund, account or share you put money into, and see them side by side.</p><button className="primary" onClick={create}>Add your first investment</button></div>
  </>
  return <>
    <header className="page-head"><h1>Invest</h1><div className="buttons"><button onClick={create}>New investment</button><button className="primary" onClick={() => add({ pocket: 'personal', kind: 'invest' })}>Log money</button></div></header>
    <dl className="stats">
      <div><dt>Worth now</dt><dd><Money cents={value} /></dd></div>
      <div><dt>You put in</dt><dd><Money cents={put} /></dd></div>
      <div><dt>Gain or loss</dt><dd><Gain value={value} put={put} /></dd></div>
      {monthly > 0 && <div><dt>Going in each month</dt><dd><Money cents={monthly} /></dd></div>}
    </dl>
    {rows.length > 1 && <section>
      <div className="section-head"><h2>Where your money is</h2><Segmented label="Group by" value={by} options={[['name', 'Investment'], ['type', 'Type'], ['place', 'Held at']]} onChange={setBy} /></div>
      <ul className="bars">{groups.map((g) => <li key={g.key}>
        <span>{g.label}</span><b>{amount(g.value)}</b><small>{percent(g.value, value)}</small>
        <div><i style={{ width: `${Math.max(0, (g.value / Math.max(groups[0].value, 1)) * 100)}%` }} /></div>
      </li>)}</ul>
    </section>}
    <section><h2>Your investments</h2>
      <ul className="rows">{rows.map(({ h, value: v, contributed, monthly: m }) => <li key={h.id}><button className="entry holding" onClick={() => open(h.id)}>
        <i className="pin" /><span><strong>{h.name}</strong><small>{[describe(h) || 'Add what it is and where it is held', m > 0 && `${amount(m)} each month`].filter(Boolean).join(', ')}</small></span>
        <span className="right"><Money cents={v} /><small><Money cents={v - contributed} sign /></small></span>
      </button></li>)}</ul>
      <p className="hint">Open one to see how it has developed, change its details or enter what it is worth today.</p>
    </section>
  </>
}

const Detail = ({ data, holding: h, add, back, edit, notify }: ScreenProps & { holding: Holding; back: () => void; edit: () => void }) => {
  const [valuing, setValuing] = useState(false)
  const s = holdingState(data, h)
  const total = sum(data.holdings.map((x) => holdingState(data, x).value))
  const history = holdingHistory(data, h)
  const monthly = monthlyInto(data, h)
  const moves = data.entries.filter((e) => e.holdingId === h.id).sort((a, b) => (a.date + a.createdAt < b.date + b.createdAt ? 1 : -1))
  const isMix = !!h.mix || !h.type || ['fund', 'etf', 'pension', 'other'].includes(h.type)
  const mix = h.mix ?? [], rest = Number((100 - sum(mix.map((m) => m.percent))).toFixed(1))
  return <>
    <button className="link back" onClick={back}>All investments</button>
    <header className="page-head"><div><h1>{h.name}</h1>{describe(h) && <p className="hint">{describe(h)}</p>}</div><div className="buttons"><button onClick={edit}>Edit details</button><button className="primary" onClick={() => setValuing(true)}>Update value</button></div></header>
    <dl className="stats">
      <div><dt>Worth now</dt><dd><Money cents={s.value} /></dd></div>
      <div><dt>You put in</dt><dd><Money cents={s.contributed} /></dd></div>
      <div><dt>Gain or loss</dt><dd><Gain value={s.value} put={s.contributed} /></dd></div>
      {data.holdings.length > 1 && total > 0 && <div><dt>Share of all investments</dt><dd>{percent(s.value, total)}</dd></div>}
      {monthly > 0 && <div><dt>Going in each month</dt><dd><Money cents={monthly} /></dd></div>}
    </dl>
    <p className="hint">{s.priced ? `Worked out from the price per unit and ${s.updated ? `the value you entered on ${showDate(s.updated)}` : 'your payments'}. Bank fees and payouts are not included, so it can differ a little from your bank. ${h.prior && !s.updated ? 'Money you put in before using this app counts from your first logged payment. ' : ''}If it differs, enter the exact figure with “Update value” and the app carries on from there.` : s.updated ? `You last entered its value on ${showDate(s.updated)}. Money added since then is counted on top.` : 'No value entered yet, so this shows what you put in. Look up the current value in your bank or broker app and use “Update value”.'}</p>
    <Source holding={h} data={data} notify={notify} />
    {h.note && <section><h2>Notes</h2><p className="note">{h.note}</p></section>}
    <div className="split">
      {history.length > 1 && <section><h2>How it has developed</h2><BalanceLine pocket="personal" currency={data.settings.currency} rows={history.map((x) => ({ month: x.month, value: x.value }))} reference={{ label: 'What you put in', values: history.map((x) => x.contributed) }} label="Worth" /></section>}
      {isMix && <section><h2>What is inside</h2>
        {mix.length ? <ul className="bars">{[...mix, ...(rest > 0 ? [{ label: 'Not specified', percent: rest }] : [])].map((m) => <li key={m.label}>
          <span>{m.label}</span><b>{amount((s.value * m.percent) / 100)}</b><small>{Math.round(m.percent)}%</small><div><i style={{ width: `${m.percent}%`, opacity: m.label === 'Not specified' ? 0.35 : 1 }} /></div>
        </li>)}</ul> : <div className="empty"><p>A fund is a mix of things, such as shares and bonds. Its factsheet lists the percentages: add them to see where your money really is.</p><button onClick={edit}>Add the mix</button></div>}
        {h.mixFrom && <p className="hint">{safeLink(h.mixFrom) ? <>Read from <a href={h.mixFrom} target="_blank" rel="noreferrer">the factsheet</a>.</> : `Read from ${h.mixFrom}.`}</p>}
      </section>}
    </div>
    <section><div className="section-head"><h2>Money in and out</h2><button onClick={() => add({ pocket: 'personal', kind: 'invest', holdingId: h.id })}>Log money</button></div>
      {moves.length || h.prior ? <ul className="rows">
        {moves.map((e) => <li key={e.id}><button className="entry" onClick={() => add(e)}><i className="pin" /><span><strong>{e.kind === 'invest' ? 'Put in' : 'Taken out'}</strong><small>{[e.note, e.monthOnly ? showMonth(monthOf(e.date)) : showDate(e.date)].filter(Boolean).join(', ')}</small></span><Money cents={e.kind === 'invest' ? e.amount : -e.amount} sign /></button></li>)}
        {!!h.prior && <li><button className="entry" onClick={edit}><i className="pin" /><span><strong>Put in earlier</strong><small>Before you used this app</small></span><Money cents={h.prior} sign /></button></li>}
      </ul> : <p className="empty">No money logged yet.</p>}
    </section>
    {h.values.length > 0 && <section><h2>Values you entered</h2>
      <ul className="rows">{[...h.values].reverse().map((v) => <li key={v.at} className="due"><i className="pin" /><div><strong>{showDay(v.date)}</strong><small>{v.date.slice(0, 4)}</small></div><Money cents={v.value} />
        <button className="icon-button" aria-label={`Remove value from ${showDate(v.date)}`} onClick={() => {
          const put = (values: Holding['values']) => update((d) => ({ ...d, holdings: d.holdings.map((x) => (x.id === h.id ? { ...x, values } : x)) }))
          put(h.values.filter((x) => x !== v)); notify('Value removed', () => put(h.values))
        }}><Icon name="close" size={18} /></button></li>)}</ul></section>}
    {valuing && <ValueDialog holding={h} onClose={() => setValuing(false)} notify={notify} />}
  </>
}

const Source = ({ holding: h, data, notify }: { holding: Holding; data: Data; notify: (m: string) => void }) => {
  const [editing, setEditing] = useState(false)
  const check = useSyncExternalStore(subscribeChecks, getChecks).get(h.id)
  const link = safeLink(h.link)
  const last = h.track && priceOn(h.prices, today())
  const old = last && last.day < addDays(today(), h.track === 'link' ? -10 : -45)
  return <section>
    <div className="section-head"><h2>Link and updates</h2><div className="buttons">
      {h.track === 'link' && link && onMac() && <button disabled={check?.busy} onClick={() => void checkLink(h.id)}>{check?.busy ? 'Reading…' : 'Check now'}</button>}
      {(link || h.track) && <button onClick={() => setEditing(true)}>Change</button>}
    </div></div>
    {link || h.track ? <div className="source">
      {link && <a href={link} target="_blank" rel="noreferrer">{new URL(link).hostname.replace(/^www\./, '')}</a>}
      {last && <p><strong>{showPrice(last.price, h.priceCurrency)}</strong> per unit on {showDate(last.day)}</p>}
      <small>{h.track === 'link' ? (last || onMac() ? 'Updated automatically from the link while the Mac app is open.' : 'Waiting for the Mac app to read the link.') : h.track === 'document' ? 'Updated when you add a document.' : 'Updated by hand.'}{h.track && h.priceCurrency && h.priceCurrency !== data.settings.currency ? ` The price is in ${h.priceCurrency}; changes in the exchange rate are not counted.` : ''}</small>
      {check?.problem ? <p className="error" role="alert">{check.problem} {last ? 'Nothing was changed: the last good price is still used.' : ''}</p>
        : old && <p className="error">This price is getting old. {h.track === 'link' ? 'Open the Mac app to update it, or check that the link still works.' : 'Add a newer document.'}</p>}
    </div> : <div className="empty"><p>Add the web page about this investment to open it from here. The app can also read the price from it, or from a document, and keep the value up to date.</p><button onClick={() => setEditing(true)}>Add a link or document</button></div>}
    {editing && <SourceDialog data={data} holding={h} onClose={() => setEditing(false)} notify={notify} />}
  </section>
}

const ValueDialog = ({ holding, onClose, notify }: { holding: Holding; onClose: () => void; notify: (m: string) => void }) => {
  const [text, setText] = useState('')
  const cents = parseAmount(text)
  const ok = cents !== null && cents >= 0
  return <Dialog title={`What is ${holding.name} worth?`} onClose={onClose}>
    <form data-pocket="personal" onSubmit={(e) => {
      e.preventDefault()
      if (!ok) return
      update((d) => ({ ...d, holdings: d.holdings.map((h) => (h.id === holding.id ? { ...h, values: [...h.values, { date: today(), at: new Date().toISOString(), value: cents, price: h.track && priceOn(h.prices, today())?.price }] } : h)) }))
      notify('Value updated'); onClose()
    }}>
      <Field label="Worth today" hint="The full value your bank or broker shows, including everything you have put in so far."><input data-focus inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="0.00" /></Field>
      <p className="error" role="alert">{text.trim() && !ok ? 'Enter an amount, for example 1250.00.' : ''}</p>
      <footer><button className="primary" disabled={!ok}>Save</button></footer>
    </form>
  </Dialog>
}

const EditDialog = ({ data, holding, onClose, onSaved }: { data: Data; holding?: Holding; onClose: () => void; onSaved: (id: string) => void }) => {
  const [name, setName] = useState(holding?.name ?? '')
  const [type, setType] = useState<HoldingType | ''>(holding?.type ?? '')
  const [place, setPlace] = useState(holding?.place ?? '')
  const [note, setNote] = useState(holding?.note ?? '')
  const [prior, setPrior] = useState<number | null>(holding?.prior ?? null)
  const [mix, setMix] = useState((holding?.mix ?? []).map((m) => ({ label: m.label, percent: String(m.percent) })))
  const [error, setError] = useState('')
  const used = holding && data.entries.some((e) => e.holdingId === holding.id)
  const total = sum(mix.map((m) => Number(m.percent.replace(',', '.')) || 0))
  const places = [...new Set(data.holdings.map((h) => h.place).filter(Boolean))]
  return <Dialog title={holding ? 'Edit investment' : 'New investment'} onClose={onClose}>
    <form data-pocket="personal" onInput={() => setError('')} onSubmit={(e) => {
      e.preventDefault()
      if (!name.trim()) return setError('Give the investment a name.')
      const parts = mix.filter((m) => m.label.trim() || m.percent.trim()).map((m) => ({ label: m.label.trim(), percent: Number(m.percent.replace(',', '.')) }))
      if (parts.some((m) => !m.label || !(m.percent > 0))) return setError('Each part of the mix needs a name and a percentage.')
      if (sum(parts.map((m) => m.percent)) > 100.01) return setError('The mix adds up to more than 100%.')
      const id = holding?.id ?? uid()
      const kept = holding?.mix && JSON.stringify(parts) === JSON.stringify(holding.mix.map((m) => ({ label: m.label, percent: m.percent })))
      const details = { name: name.trim(), type: type || undefined, place: place.trim() || undefined, note: note.trim() || undefined, prior: prior ?? undefined, mix: parts.length ? parts : undefined, mixFrom: kept ? holding?.mixFrom : undefined }
      update((d) => ({ ...d, holdings: holding ? d.holdings.map((h) => (h.id === id ? { ...h, ...details } : h)) : [...d.holdings, { id, values: [], ...details }] }))
      onSaved(id); onClose()
    }}>
      <Field label="Name"><input data-focus value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="Dynamic fund" /></Field>
      <div className="row">
        <Field label="Type"><select value={type} onChange={(e) => setType(e.target.value as HoldingType)}><option value="">Not set</option>{Object.entries(holdingTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Held at"><input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Your bank or broker" list="places" /><datalist id="places">{places.map((p) => <option key={p} value={p} />)}</datalist></Field>
      </div>
      <div className="field"><span>What is inside (optional)</span>
        <ul className="edit-rows">{mix.map((m, i) => <li key={i}>
          <input aria-label="Part" value={m.label} placeholder="Shares" onChange={(e) => setMix(mix.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input className="amount-field" aria-label={`${m.label || 'Part'} percent`} inputMode="decimal" value={m.percent} placeholder="%" onChange={(e) => setMix(mix.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))} />
          <button type="button" className="icon-button" aria-label={`Remove ${m.label || 'part'}`} onClick={() => setMix(mix.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button></li>)}</ul>
        <div className="chips">{['Shares', 'Bonds', 'Property', 'Cash'].filter((l) => !mix.some((m) => m.label === l)).map((l) => <button key={l} type="button" className="chip" onClick={() => setMix([...mix, { label: l, percent: '' }])}>+ {l}</button>)}<button type="button" className="chip" onClick={() => setMix([...mix, { label: '', percent: '' }])}>+ Other</button></div>
        {mix.length > 0 && <small>Adds up to {Number(total.toFixed(1))}%.</small>}
      </div>
      <Field label="Notes"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Strategy, fees, how to withdraw" /></Field>
      <Field label="Put in before using this app" hint="Counts towards what you put in, without changing your cash."><AmountField label="Put in before using this app" value={prior} onCommit={setPrior} /></Field>
      <p className="error" role="alert">{error}</p>
      <footer>
        {holding && !used && <button type="button" className="danger" onClick={() => { if (!confirm(`Delete ${holding.name}?`)) return; update((d) => ({ ...d, holdings: d.holdings.filter((h) => h.id !== holding.id), recurring: d.recurring.filter((r) => r.holdingId !== holding.id) })); onClose() }}>Delete</button>}
        <button className="primary">Save</button>
      </footer>
    </form>
  </Dialog>
}
