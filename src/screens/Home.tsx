import { useState } from 'react'
import type { Data, Pocket, Recurring } from '../types'
import type { ScreenProps } from '../App'
import { balance, due, logOnce, pace, personalOutlook, runsOut } from '../calc'
import { addDays, addMonths, daysBetween, monthOf, showDate, showDay, today } from '../dates'
import { uid } from '../defaults'
import { amount, parseAmount } from '../money'
import { update, useSync } from '../store'
import { Dialog, Field, Icon, Money, currentCycle, pocketName } from '../ui'
import { SyncLine } from '../Sync'
import { EntryRow } from './Activity'
import { repeatName } from './Repeating'

export const Home = ({ data, add, report, notify, go }: ScreenProps) => {
  const [checking, setChecking] = useState<Pocket | null>(null)
  const sync = useSync().state
  // Automatic entries wait for syncing. Without a connection they can still be added by hand.
  const items = due(data, today(), sync === 'offline' || sync === 'error')
  const active = data.recurring.filter((r) => !r.paused)
  const next = active.map((r) => r.next).sort()[0]
  const recent = [...data.entries].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.date < b.date ? 1 : -1)).slice(0, 6)
  return (
    <>
      <header className="page-head"><h1>{data.settings.name ? `Hi, ${data.settings.name}` : 'Your money'}</h1><button onClick={report}><Icon name="share" size={18} />Report</button></header>
      <div className="home-sync"><SyncLine /></div>
      <div className="pockets">
        {(['study', 'personal'] as const).map((p) => <PocketCard key={p} data={data} pocket={p} add={() => add({ pocket: p })} check={() => setChecking(p)} />)}
      </div>
      {items.length > 0 && <section>
        <h2>Due now</h2>
        <ul className="rows">{items.map((r) => <DueRow key={r.id} data={data} item={r} notify={notify} />)}</ul>
      </section>}
      <a className="repeat-link" href="#repeating"><span><strong>Repeating entries</strong><small>{active.length ? `${active.length} active, next on ${showDate(next)}` : 'Rent, phone, subscriptions: let the app add them for you'}</small></span><span aria-hidden="true">Manage</span></a>
      <section>
        <div className="section-head"><h2>Latest entries</h2>{recent.length > 0 && <button className="link" onClick={() => go('activity')}>See all</button>}</div>
        {recent.length ? <ul className="rows">{recent.map((e) => <EntryRow key={e.id} data={data} entry={e} onOpen={() => add(e)} showDate />)}</ul>
          : <p className="empty">Nothing here yet. Start with the money you have now: use “Check balance” on each pocket, then add entries as you spend.</p>}
      </section>
      {checking && <CheckDialog data={data} pocket={checking} onClose={() => setChecking(null)} notify={notify} />}
    </>
  )
}

const PocketCard = ({ data, pocket, add, check }: { data: Data; pocket: Pocket; add: () => void; check: () => void }) => {
  const now = today()
  const cash = balance(data, pocket, now)
  const p = pace(data, pocket)
  const end = pocket === 'study' ? runsOut(cash, p.monthly) : null
  const outlook = pocket === 'personal' ? personalOutlook(data) : null
  const month = data.entries.filter((e) => e.pocket === pocket && e.kind === 'expense' && monthOf(e.date) === monthOf(now) && e.date <= now).reduce((a, e) => a + e.amount, 0)
  return (
    <article className="pocket" data-pocket={pocket}>
      <h2>{pocketName[pocket]}</h2>
      <p className="balance"><Money cents={cash} /></p>
      {pocket === 'study' && end && <Runway data={data} end={end} />}
      {pocket === 'study' && !end && <p className="pocket-note">{p.monthly ? 'Lasts more than ten years at your usual pace.' : 'Add some spending to see how long this lasts.'}</p>}
      {pocket === 'personal' && (outlook
        ? <p className="pocket-note">In a usual month: <b>{amount(outlook.income, false)}</b> in, <b>{amount(outlook.spent, false)}</b> spent, <b>{amount(outlook.invested, false)}</b> invested.</p>
        : <p className="pocket-note">Add what you earn and spend to see your usual month.</p>)}
      <p className="pocket-note">Spent this month: <b>{amount(month)}</b></p>
      <div className="pocket-actions"><button onClick={add}>Add entry</button><button onClick={check}>Check balance</button></div>
    </article>
  )
}

/** A time line from today: how far the money reaches, and where the current or planned cycle ends. */
const Runway = ({ data, end }: { data: Data; end: string }) => {
  const now = today()
  const cycle = currentCycle(data)
  const remaining = cycle && daysBetween(now, cycle.end) >= 14 ? cycle.end : undefined
  const goal = remaining ?? (data.plan.end > now ? data.plan.end : undefined)
  const goalName = remaining ? cycle!.name : 'Your next plan'
  const reach = daysBetween(now, end), target = goal ? daysBetween(now, goal) : 0
  const scale = Math.max(reach, target, 1) * 1.04
  return (
    <div className="runway">
      <p>{reach <= 0 ? 'This pocket is empty.' : <>Lasts until about <b>{showDate(end)}</b></>}</p>
      <div className="track" aria-hidden="true"><i style={{ width: `${(reach / scale) * 100}%` }} />{goal && <span style={{ left: `${(target / scale) * 100}%` }} />}</div>
      {goal && <small>{goalName} ends {showDate(goal)}{end < goal ? `: ${daysBetween(end, goal)} days short` : ', so everyday costs are covered'}</small>}
    </div>
  )
}

const DueRow = ({ data, item, notify }: { data: Data; item: Recurring; notify: (m: string) => void }) => {
  const name = repeatName(data, item)
  const advance = (d: Data) => d.recurring.map((r) => (r.id === item.id ? { ...r, next: addMonths(r.next, r.everyMonths, r.day) } : r))
  return (
    <li className="due" data-pocket={item.pocket}>
      <i className="pin" /><div><strong>{name}</strong><small>{pocketName[item.pocket]}, {showDay(item.next)}</small></div>
      <Money cents={item.amount} />
      <button onClick={() => { update((d) => ({ ...d, recurring: advance(d) })); notify(`${name} skipped this time`) }}>Skip</button>
      <button className="primary" onClick={() => {
        update((d) => logOnce(d, item.id))
        notify(`${name} logged`)
      }}>Log it</button>
    </li>
  )
}

const CheckDialog = ({ data, pocket, onClose, notify }: { data: Data; pocket: Pocket; onClose: () => void; notify: (m: string) => void }) => {
  const [text, setText] = useState('')
  const expected = balance(data, pocket, today())
  const real = parseAmount(text)
  const diff = real === null ? null : real - expected
  const first = !data.entries.some((e) => e.pocket === pocket || e.kind === 'transfer')
  return (
    <Dialog title={`Check ${pocketName[pocket]} balance`} onClose={onClose}>
      <form data-pocket={pocket} onSubmit={(e) => {
        e.preventDefault()
        if (diff === null) return
        if (diff) update((d) => ({ ...d, entries: [...d.entries, { id: uid(), date: first ? addDays(today(), -1) : today(), pocket, kind: 'adjust', amount: diff, note: first ? 'Starting balance' : 'Balance correction', createdAt: new Date().toISOString() }] }))
        notify(diff ? 'Balance updated' : 'Your balance already matches')
        onClose()
      }}>
        <p>The app expects <Money cents={expected} />. Enter what you really have, and any difference is logged as a correction.</p>
        <Field label="Real balance"><input data-focus inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="0.00" /></Field>
        <p className="hint">{diff === null ? '\u00a0' : diff === 0 ? 'That matches.' : <>Difference: <Money cents={diff} sign /></>}</p>
        <footer><button className="primary" disabled={diff === null}>Save</button></footer>
      </form>
    </Dialog>
  )
}
