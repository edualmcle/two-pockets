import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Cycle, Data, Pocket, Range } from './types'
import { addDays, addMonths, monthEnd, monthOf, today } from './dates'
import { fullRange } from './calc'
import { amount, parseAmount } from './money'
import { useData } from './store'

export const pocketName: Record<Pocket, string> = { study: 'Study', personal: 'Personal' }

export const Icon = ({ name, size = 22 }: { name: keyof typeof paths; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
)
const paths = {
  home: 'M4 5h7v11a3.5 3.5 0 0 1-7 0zM13.5 9H20v7a3.2 3.2 0 0 1-6.5 0z',
  list: 'M4 6h16M4 12h16M4 18h10',
  chart: 'M5 20v-7M12 20V4M19 20v-10',
  plan: 'M4 19 10 12l4 4 6-9M20 7h-5M20 7v5',
  invest: 'M12 20v-9M12 11c0-4 3-6 7-6 0 4-3 6-7 6zM12 14c0-3-2.5-5-6.500-5 0 3 2.500 5 6.500 5z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800v4.400M9 14.800v4.400',
  share: 'M12 15V4M8 7.500 12 4l4 3.500M5 13v6h14v-6',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
}

export const Money = ({ cents, sign, whole }: { cents: number; sign?: boolean; whole?: boolean }) => {
  const currency = useData()?.settings.currency ?? 'CHF'
  return <span className="money"><small>{currency}</small> {sign && cents > 0 ? '+' : ''}{amount(cents, !whole)}</span>
}

export const PocketTabs = ({ value, onChange }: { value: Pocket; onChange: (p: Pocket) => void }) => (
  <div className="pocket-tabs" role="group" aria-label="Pocket">
    {(['study', 'personal'] as const).map((p) => (
      <button key={p} type="button" data-pocket={p} aria-pressed={value === p} onClick={() => onChange(p)}>{pocketName[p]}</button>
    ))}
  </div>
)

export const Segmented = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
  <div className="segmented" role="group" aria-label={label}>
    {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
  </div>
)

export const Dialog = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
    // showModal() focuses the close button; the main field is more useful.
    ref.current?.querySelector<HTMLElement>('[data-focus]')?.focus()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose() } }} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-body">
        <header><h2 id={id}>{title}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  )
}

export const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
)

/** Money input that commits on blur. Accepts sums such as 2*3.90. */
export const AmountField = ({ value, onCommit, label, allowNegative }: { value: number | null; onCommit: (cents: number | null) => void; label: string; allowNegative?: boolean }) => {
  const shown = value === null ? '' : amount(value)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const commit = () => {
    if (!text.trim()) return onCommit(null)
    const v = parseAmount(text)
    if (v === null || (v < 0 && !allowNegative)) setText(shown)
    else { setText(amount(v)); if (v !== value) onCommit(v) }
  }
  return <input className="amount-field" inputMode="decimal" aria-label={label} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
}

export type Lens = { id: string; start?: string; end?: string }
export const lensRange = (d: Data, lens: Lens): Range => {
  const now = today()
  const cycle = d.cycles.find((c) => c.id === lens.id)
  if (cycle) return { start: cycle.start, end: cycle.end }
  if (lens.id === 'month') return { start: monthOf(now) + '-01', end: monthEnd(monthOf(now)) }
  if (lens.id === 'half') return { start: addMonths(monthOf(now) + '-01', -5), end: monthEnd(monthOf(now)) }
  if (lens.id === 'custom' && lens.start && lens.end && lens.start <= lens.end) return { start: lens.start, end: lens.end }
  return fullRange(d)
}
export const currentCycle = (d: Data): Cycle | undefined => {
  const now = today()
  return d.cycles.find((c) => c.start <= now && c.end >= now)
}
export const defaultLens = (d: Data): Lens => ({ id: (currentCycle(d) ?? [...d.cycles].filter((c) => c.end < today()).sort((a, b) => (a.end < b.end ? 1 : -1))[0])?.id ?? 'all' })

export const LensPicker = ({ data, lens, onChange }: { data: Data; lens: Lens; onChange: (l: Lens) => void }) => {
  const r = lensRange(data, lens)
  const known = ['month', 'half', 'custom'].includes(lens.id) || data.cycles.some((c) => c.id === lens.id)
  return (
    <div className="lens">
      <select aria-label="Period" value={known ? lens.id : 'all'} onChange={(e) => onChange(e.target.value === 'custom' ? { id: 'custom', ...r } : { id: e.target.value })}>
        {data.cycles.length > 0 && <optgroup label="Your cycles">{[...data.cycles].sort((a, b) => (a.start < b.start ? 1 : -1)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}
        <optgroup label="Any time"><option value="month">This month</option><option value="half">Last 6 months</option><option value="all">All time</option><option value="custom">Custom dates</option></optgroup>
      </select>
      {lens.id === 'custom' && <>
        <input type="date" aria-label="From" value={lens.start ?? r.start} max={lens.end} onChange={(e) => e.target.value && onChange({ ...lens, start: e.target.value })} />
        <input type="date" aria-label="To" value={lens.end ?? r.end} min={lens.start} onChange={(e) => e.target.value && onChange({ ...lens, end: e.target.value })} />
      </>}
    </div>
  )
}

export const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  useEffect(() => {
    if (!ref.current) return
    const o = new ResizeObserver(([e]) => setWidth(Math.max(240, e.contentRect.width)))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, width] as const
}

export const nextCycleDates = (d: Data): Range => {
  const last = [...d.cycles].sort((a, b) => (a.end < b.end ? 1 : -1))[0]
  const start = last ? addDays(last.end, 1) : monthOf(today()) + '-01'
  return { start, end: addDays(addMonths(start, 6), -1) }
}
