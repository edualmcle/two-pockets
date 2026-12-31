import { useState } from 'react'
import type { Plan, Pocket } from '../types'
import type { ScreenProps } from '../App'
import { byCategory, forecast, personalOutlook } from '../calc'
import { addMonths, monthOf, showDate, showMonth, today } from '../dates'
import { uid } from '../defaults'
import { amount } from '../money'
import { update } from '../store'
import { AmountField, Field, Icon, Money, PocketTabs, Segmented } from '../ui'

const count = (n: number) => `${Number(n.toFixed(1))} ${n === 1 ? 'month' : 'months'}`

export const PlanScreen = ({ data, report }: ScreenProps) => {
  const [pocket, setPocket] = useState<Pocket>('study')
  return (
    <>
      <header className="page-head"><h1>Plan</h1>{pocket === 'study' && <button onClick={report}><Icon name="share" size={18} />Report</button>}</header>
      <div className="filters"><PocketTabs value={pocket} onChange={setPocket} /></div>
      {pocket === 'study' ? <StudyPlan data={data} /> : <PersonalPlan data={data} />}
    </>
  )
}

const StudyPlan = ({ data }: Pick<ScreenProps, 'data'>) => {
  const f = forecast(data)
  const plan = data.plan
  const set = (p: Partial<Plan>) => update((d) => ({ ...d, plan: { ...d.plan, ...p } }))
  const invalid = plan.end < plan.start || plan.end < today()
  // Suggest one-offs that were actually paid in the last half year.
  const past = byCategory(data, 'study', { start: addMonths(monthOf(today()) + '-01', -6), end: today() }).filter((c) => c.category?.oneOff && c.total > 0 && !plan.oneOffs.some((o) => o.label === c.category!.name))
  const row = (label: string, cents: number, cls?: string) => <div className={cls}><dt>{label}</dt><dd><Money cents={cents} whole /></dd></div>
  return (
    <div data-pocket="study" className="plan">
      <section className="plan-dates">
        <div className="row">
          <Field label="Plan from"><input type="date" value={plan.start} onChange={(e) => e.target.value && set({ start: e.target.value })} /></Field>
          <Field label="Until"><input type="date" value={plan.end} min={plan.start} onChange={(e) => e.target.value && set({ end: e.target.value })} /></Field>
        </div>
        <p className="hint">Any length works. {f.pace.months.length > 0 && !f.pace.rough && `Averages come from ${f.pace.months.length === 1 ? showMonth(f.pace.months[0]) : `${showMonth(f.pace.months[0])} to ${showMonth(f.pace.months.at(-1)!)}`}.`}</p>
      </section>
      {invalid ? <p className="empty">Pick an end date that is after the start and still ahead.</p> : <>
        <section className="ask" aria-live="polite">
          <p>{f.ask > 0 ? 'Your parents would need to send' : 'Nothing more is needed'}</p>
          <p className="balance"><Money cents={f.ask > 0 ? Math.ceil(f.ask / 1000) * 1000 : 0} whole /></p>
          <p>{f.ask > 0 ? `to cover ${count(f.months)}, ${showDate(f.from)} to ${showDate(f.end)}.` : f.pace.monthly || f.oneOffTotal ? `After everything below, about ${data.settings.currency} ${amount(f.left, false)} would be left on ${showDate(f.end)}.` : 'Log some study spending first, or type your monthly costs below.'}</p>
          {f.pace.rough && f.pace.monthly > 0 && <p><b>Rough estimate:</b> there is no complete month of spending yet.</p>}
        </section>
        <div className="split">
          <section><h2>Each month</h2>
            <p className="hint">Change a figure if you know it will differ, for example a new rent.</p>
            <ul className="edit-rows">{f.lines.map((l) => {
              const name = data.categories.find((c) => c.id === l.id)?.name ?? 'No category'
              const own = l.id in plan.overrides
              return <li key={l.id}><span>{name}{own && <button className="link" onClick={() => { const { [l.id]: _, ...rest } = plan.overrides; set({ overrides: rest }) }}>use average {amount(l.average, false)}</button>}</span>
                <AmountField label={`${name} per month`} value={Math.round(l.monthly)} onCommit={(v) => { if (v !== null) set({ overrides: { ...plan.overrides, [l.id]: v } }) }} /></li>
            })}</ul>
            <AddCost data={data} used={f.lines.map((l) => l.id)} onAdd={(id) => set({ overrides: { ...plan.overrides, [id]: 0 } })} />
          </section>
          <section><h2>One-off costs</h2>
            <p className="hint">Tuition, permits, a deposit. These are not part of the monthly average.</p>
            <ul className="edit-rows">{plan.oneOffs.map((o) => <li key={o.id}>
              <input aria-label="Name of cost" value={o.label} placeholder="Name" onChange={(e) => set({ oneOffs: plan.oneOffs.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })} />
              <AmountField label={`${o.label || 'Cost'} amount`} value={o.amount} onCommit={(v) => set({ oneOffs: plan.oneOffs.map((x) => (x.id === o.id ? { ...x, amount: v ?? 0 } : x)) })} />
              <button className="icon-button" aria-label={`Remove ${o.label || 'cost'}`} onClick={() => set({ oneOffs: plan.oneOffs.filter((x) => x.id !== o.id) })}><Icon name="close" size={18} /></button></li>)}</ul>
            <div className="chips">
              {past.map((c) => <button key={c.id} className="chip" onClick={() => set({ oneOffs: [...plan.oneOffs, { id: uid(), label: c.category!.name, amount: c.total }] })}>+ {c.category!.name} {amount(c.total, false)}, as last time</button>)}
              <button className="chip" onClick={() => set({ oneOffs: [...plan.oneOffs, { id: uid(), label: '', amount: 0 }] })}>+ Add a cost</button>
            </div>
            <h2>Safety cushion</h2>
            <Segmented label="Safety cushion" value={plan.safety} options={[['none', 'None'], ['likely', 'Normal'], ['safe', 'Careful']]} onChange={(safety) => set({ safety })} />
            <p className="hint">{plan.safety === 'none' ? 'Covers an average period. About half the time it would not be enough.' : `Sized to be enough about ${plan.safety === 'likely' ? '4 times in 5' : '19 times in 20'}, going by how much your months vary.`}</p>
          </section>
        </div>
        <section><h2>How it adds up</h2>
          <dl className="sums">
            {row(`Everyday costs, ${count(f.months)} at ${amount(f.monthly, false)}`, f.everyday)}
            {row('One-off costs', f.oneOffTotal)}
            {row('Safety cushion', f.cushion)}
            {row('Total needed', f.need, 'total')}
            {row('In the study pocket today', -f.cash)}
            {f.gap > 0 && row(`Usual spending until ${showDate(plan.start)}`, f.gap)}
            {row(f.ask > 0 ? 'Still missing' : 'Left over', f.ask > 0 ? f.ask : f.left, 'total')}
          </dl>
        </section>
      </>}
    </div>
  )
}

const AddCost = ({ data, used, onAdd }: Pick<ScreenProps, 'data'> & { used: string[]; onAdd: (id: string) => void }) => {
  const rest = data.categories.filter((c) => c.pocket === 'study' && c.kind === 'expense' && !c.oneOff && !used.includes(c.id))
  return rest.length ? <div className="chips">{rest.map((c) => <button key={c.id} className="chip" onClick={() => onAdd(c.id)}>+ {c.name}</button>)}</div> : null
}

const PersonalPlan = ({ data }: Pick<ScreenProps, 'data'>) => {
  const [months, setMonths] = useState(6)
  const o = personalOutlook(data)
  if (!o) return <p className="empty">Add personal income and spending first. The outlook builds on your own months.</p>
  const later = o.cash + o.net * months
  return (
    <div data-pocket="personal" className="plan">
      <section className="ask">
        <p>If your months stay like this, in {months} months you would have</p>
        <p className="balance"><Money cents={later} whole /></p>
        <p>in cash, plus {data.settings.currency} {amount(o.invested * months, false)} more put into investments.</p>
        {later < 0 && <p><b>That is below zero:</b> you are spending and investing more than comes in.</p>}
      </section>
      <Field label={`Look ahead: ${months} months`}><input type="range" min={1} max={24} value={months} onChange={(e) => setMonths(Number(e.target.value))} /></Field>
      <section><h2>Your usual month</h2>
        <dl className="sums">
          <div><dt>Received</dt><dd><Money cents={o.income} whole /></dd></div>
          <div><dt>Spent</dt><dd><Money cents={-o.spent} whole /></dd></div>
          <div><dt>Invested</dt><dd><Money cents={-o.invested} whole /></dd></div>
          <div className="total"><dt>Change in cash</dt><dd><Money cents={o.net} whole sign /></dd></div>
        </dl>
        <p className="hint">Average of {o.months.length === 1 ? showMonth(o.months[0]) : `${showMonth(o.months[0])} to ${showMonth(o.months.at(-1)!)}`}. Investment gains are not predicted.</p>
      </section>
    </div>
  )
}
