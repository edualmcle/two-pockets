import { useState } from 'react'
import type { Data, Holding } from './types'
import { holdingState } from './calc'
import { showDate } from './dates'
import type { Found } from './reader'
import { applyFound, doubt, readFile, readLink } from './source'
import { onMac, update, useSync } from './store'
import { Dialog, Field, Money } from './ui'

export const showPrice = (price: number, currency = '') => `${currency} ${price.toFixed(Math.abs(price * 100 - Math.round(price * 100)) > 1e-6 ? 4 : 2)}`.trim()
export const safeLink = (s?: string) => (s && /^https:\/\//i.test(s) ? s : undefined)

type Track = NonNullable<Holding['track']> | 'hand'
const options: [Track, string, string][] = [
  ['link', 'Automatically from the link', 'Reads the price on that page and works out what your money is worth.'],
  ['document', 'From documents I add', 'For example the factsheet, as a PDF, CSV or saved web page.'],
  ['hand', 'Only by hand', 'You enter the value. The link is just there to open.'],
]

export const SourceDialog = ({ data, holding: h, onClose, notify }: { data: Data; holding: Holding; onClose: () => void; notify: (m: string) => void }) => {
  const [link, setLink] = useState(h.link ?? '')
  const [track, setTrack] = useState<Track>(h.track ?? (h.link ? 'hand' : 'link'))
  const [found, setFound] = useState<Found | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const synced = useSync().state !== 'off'
  const mac = onMac()
  const typed = link.trim(), address = typed && !/^[a-z]+:/i.test(typed) ? `https://${typed}` : typed
  const reset = () => { setFound(null); setError('') }

  const save = (f?: Found) => {
    const changed = address !== (h.link ?? '')
    update((d) => ({ ...d, holdings: d.holdings.map((x) => {
      if (x.id !== h.id) return x
      const next: Holding = { ...x, link: address || undefined, track: track === 'hand' ? undefined : track }
      if (f) return applyFound(d, next, f, !!doubt(x, f))
      // The Mac reads a new link later, so what is known about the old one must not get in its way.
      return track === 'link' && changed ? { ...next, isin: undefined, priceCurrency: undefined, prices: undefined } : next
    }) }))
    notify('Saved'); onClose()
  }
  const read = async (from: () => Promise<Found>) => {
    reset(); setBusy(true)
    try { setFound(await from()) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const submit = () => {
    if (address && !(safeLink(address) && URL.canParse(address))) return setError('Enter a full web address that starts with https://.')
    if (track === 'link' && !address) return setError('Paste the link first.')
    if (found) return save(found)
    if (track === 'link' && mac) return void read(() => readLink(address))
    save()
  }
  const warning = found && doubt(h, found)
  const days = found ? Object.keys(found.prices).sort() : []
  const preview = found && applyFound(data, { ...h, track: 'link' }, found, !!warning)
  const app = data.settings.currency

  return <Dialog title="Link and updates" onClose={onClose}>
    <form data-pocket="personal" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) submit() }}>
      <Field label="Link" hint="The page of your bank or fund company about this investment."><input data-focus type="url" inputMode="url" value={link} disabled={busy} onChange={(e) => { setLink(e.target.value); reset() }} placeholder="https://" /></Field>
      <fieldset className="options" disabled={busy}><legend>How to keep the value up to date</legend>
        {options.map(([id, label, hint]) => <label key={id}><input type="radio" name="track" checked={track === id} onChange={() => { setTrack(id); reset() }} /><span>{label}<small>{hint}</small></span></label>)}
      </fieldset>
      {track === 'link' && !mac && <p className="hint">{synced ? 'Websites do not let this page read them, so your Mac app does it and the result arrives here by syncing.' : 'Websites do not let this page read them. Automatic reading needs the Mac version of Two Pockets, or you can add a document instead.'}</p>}
      {track === 'document' && <label className="button">Choose a document<input type="file" accept=".pdf,.csv,.txt,.html,.htm" className="visually-hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(() => readFile(f)) }} /></label>}
      <p className="hint" role="status">{busy ? 'Reading…' : ''}</p>
      {found && preview && <div className="found">
        <strong>{found.name ?? 'Found'}</strong>
        <dl>
          <div><dt>Price per unit</dt><dd>{showPrice(found.price, found.currency)}, {showDate(found.date)}</dd></div>
          {days.length > 1 && <div><dt>Earlier prices</dt><dd>{days.length - 1}, since {showDate(days[0])}</dd></div>}
          {found.isin && <div><dt>ISIN</dt><dd>{found.isin}</dd></div>}
          {found.mix && <div><dt>What is inside</dt><dd>{found.mix.map((m) => `${m.label} ${m.percent}%`).join(', ')}{h.mix && !h.mixFrom ? ' (yours stays as you typed it)' : ''}</dd></div>}
          <div><dt>Your money would show as</dt><dd><Money cents={holdingState(data, preview).value} /></dd></div>
        </dl>
        {found.currency && found.currency !== app && <p className="hint">The price is in {found.currency}. Changes in the exchange rate to {app} are not counted.</p>}
        {warning ? <p className="error" role="alert">{warning} If you continue, the earlier prices are replaced.</p> : <p className="hint">Check that this is your investment before you continue.</p>}
      </div>}
      <p className="error" role="alert">{error}</p>
      <footer><button className="primary" disabled={busy}>{found ? (warning ? 'Use it anyway' : 'Use this') : track === 'link' && mac ? 'Read the link' : 'Save'}</button></footer>
    </form>
  </Dialog>
}
