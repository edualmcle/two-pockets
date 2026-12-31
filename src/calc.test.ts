import { describe, expect, it } from 'vitest'
import type { Data, Entry } from './types'
import { emptyData } from './defaults'
import { balance, forecast, groupHoldings, holdingHistory, holdingState, logDue, logOnce, due, monthlyInto, pace, setRepeatMode, runsOut, summarize } from './calc'
import { addMonths, monthSpan } from './dates'
import { amount, parseAmount } from './money'

let n = 0
const e = (x: Partial<Entry>): Entry => ({ id: String(n++), date: '2030-01-05', pocket: 'study', kind: 'expense', amount: 1000, createdAt: '2030-01-05T10:00', ...x })
const make = (entries: Entry[], x: Partial<Data> = {}): Data => ({ ...emptyData(), entries, ...x })

describe('money', () => {
  it('parses plain amounts and sums', () => {
    expect(parseAmount('3.90')).toBe(390)
    expect(parseAmount("1'234,5")).toBe(123450)
    expect(parseAmount('2*3.9+11')).toBe(1880)
    expect(parseAmount('-10.80+10.10')).toBe(-70)
    expect(parseAmount('12.')).toBe(1200)
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('5+')).toBeNull()
  })
  it('formats', () => {
    expect(amount(123456789)).toBe("1'234'567.89")
    expect(amount(-5)).toBe('-0.05')
    expect(amount(-20, false)).toBe('0')
  })
})

describe('dates', () => {
  it('clamps month ends and measures spans', () => {
    expect(addMonths('2030-01-31', 1)).toBe('2030-02-28')
    expect(monthSpan('2030-01-01', '2030-06-30')).toBe(6)
    expect(monthSpan('2030-01-15', '2030-02-14')).toBe(1)
    expect(monthSpan('2030-02-01', '2030-02-14')).toBe(0.5)
    expect(monthSpan('2030-02-02', '2030-02-01')).toBe(0)
  })
})

describe('balances', () => {
  const d = make([
    e({ kind: 'income', amount: 100000 }), e({ amount: 20000 }), e({ kind: 'transfer', amount: 5000 }),
    e({ kind: 'adjust', amount: -70 }), e({ pocket: 'personal', kind: 'invest', amount: 3000 }),
  ])
  it('keeps the pockets apart', () => {
    expect(balance(d, 'study')).toBe(74930)
    expect(balance(d, 'personal')).toBe(2000)
  })
  it('always reconciles', () => {
    for (const p of ['study', 'personal'] as const) {
      const s = summarize(d, p, { start: '2030-01-01', end: '2030-01-31' })
      expect(s.opening + s.income - s.spent - s.invested + s.moved + s.adjusted).toBe(s.closing)
    }
  })
})

describe('forecast', () => {
  const entries = ['01', '02', '03'].flatMap((m, i) => [
    e({ date: `2030-${m}-01`, categoryId: 's-rent', amount: 70000 }),
    e({ date: `2030-${m}-09`, categoryId: 's-food', amount: 30000 + i * 1000 }),
  ])
  entries.push(e({ date: '2030-01-01', kind: 'income', amount: 500000 }), e({ date: '2030-02-01', categoryId: 's-tuition', amount: 80000 }))
  const d = make(entries, { plan: { start: '2030-05-01', end: '2030-08-31', overrides: {}, oneOffs: [{ id: 'a', label: 'Tuition', amount: 80000 }], safety: 'none' } })
  it('leaves one-offs and unfinished months out of the pace', () => {
    const p = pace(make([...entries, e({ date: '2030-04-02', categoryId: 's-food', amount: 99 })]), 'study', '2030-04-10')
    expect(p.months).toEqual(['2030-01', '2030-02', '2030-03'])
    expect(p.monthly).toBe(101000)
    expect(p.spread).toBe(1000)
  })
  it('works out the missing amount, including spending before the start', () => {
    const f = forecast(d, '2030-03-31')
    expect(f.months).toBe(4)
    expect(f.need).toBe(4 * 101000 + 80000)
    expect(f.gap).toBe(101000)
    expect(f.ask).toBe(f.need - (f.cash - 101000))
  })
  it('honours overrides and adds a cushion that grows with uncertainty', () => {
    const f = forecast({ ...d, plan: { ...d.plan, overrides: { 's-rent': 80000 }, safety: 'safe' } }, '2030-03-31')
    expect(f.monthly).toBe(111000)
    expect(f.cushion).toBeCloseTo(1.65 * 1000 * Math.sqrt(4 + 16 / 3))
  })
  it('copes with no data', () => {
    expect(forecast(make([]), '2030-03-31').ask).toBe(0)
    expect(runsOut(0, 0)).toBeNull()
    expect(runsOut(200000, 100000, '2030-01-01')).toBe('2030-03-01')
  })
})

it('values holdings from the last update plus later contributions', () => {
  const h = { id: 'h', name: 'Fund', values: [{ date: '2030-01-10', at: '2030-01-10T12:00', value: 12000 }] }
  const inv = (date: string, amount: number, kind: Entry['kind'] = 'invest') => e({ pocket: 'personal', kind, holdingId: 'h', date, amount, createdAt: date + 'T09:00' })
  const s = holdingState(make([inv('2030-01-01', 10000), inv('2030-02-01', 5000), inv('2030-03-01', 2000, 'divest')]), h)
  expect(s).toEqual({ contributed: 13000, value: 15000, updated: '2030-01-10' })
})

it('keeps investments apart and follows them over time', () => {
  const inv = (holdingId: string, date: string, amount: number) => e({ pocket: 'personal', kind: 'invest', holdingId, date, amount, createdAt: date + 'T09:00' })
  const a = { id: 'a', name: 'A', type: 'fund' as const, place: 'My Bank', prior: 1000, values: [{ date: '2030-02-15', at: '2030-02-15T12:00', value: 12500 }] }
  const b = { id: 'b', name: 'B', type: 'etf' as const, place: 'my bank', values: [] }
  const d = make([inv('a', '2030-01-01', 5000), inv('a', '2030-02-01', 5000), inv('a', '2030-03-01', 5000), inv('b', '2030-03-01', 700)], { holdings: [a, b] })
  expect(holdingHistory(d, a, '2030-03-10')).toEqual([
    { month: '2030-01', contributed: 6000, value: 6000 }, { month: '2030-02', contributed: 11000, value: 12500 }, { month: '2030-03', contributed: 16000, value: 17500 },
  ])
  expect(groupHoldings(d, 'name').map((g) => g.value)).toEqual([17500, 700])
  expect(groupHoldings(d, 'place')).toMatchObject([{ value: 18200 }])
  expect(groupHoldings(d, 'type').map((g) => g.label)).toEqual(['Managed fund', 'Index fund or ETF'])
})

describe('repeating entries', () => {
  const rent = { id: 'r', pocket: 'study' as const, kind: 'expense' as const, amount: 70000, day: 31, everyMonths: 1, next: '2030-01-31', auto: true }
  it('adds every missed date once and keeps the day of the month', () => {
    const d = logDue(make([], { recurring: [rent] }), '2030-03-31')
    expect(d.entries.map((x) => x.date)).toEqual(['2030-01-31', '2030-02-28', '2030-03-31'])
    expect(d.recurring[0].next).toBe('2030-04-30')
    expect(logDue(d, '2030-03-31')).toBe(d)
  })
  it('does nothing before the date, when paused, or when it should ask', () => {
    for (const [r, day] of [[rent, '2030-01-30'], [{ ...rent, paused: true }, '2030-03-31'], [{ ...rent, auto: undefined }, '2030-03-31']] as const) {
      const d = make([], { recurring: [r] })
      expect(logDue(d, day)).toBe(d)
    }
    expect(due(make([], { recurring: [{ ...rent, auto: undefined }, { ...rent, id: 'p', auto: undefined, paused: true }, rent] }), '2030-03-31').length).toBe(1)
  })
  it('never adds the same date twice, for example after another device did', () => {
    const d = make([], { recurring: [rent] }), once = logOnce(d, 'r')
    expect(logOnce({ ...once, recurring: d.recurring }, 'r').entries.length).toBe(1)
  })
  it('leaves out dates that passed during a pause', () => {
    expect(setRepeatMode({ ...rent, paused: true }, 'auto', '2030-03-05')).toMatchObject({ next: '2030-03-31', auto: true, paused: undefined })
    expect(monthlyInto(make([], { recurring: [{ ...rent, kind: 'invest', holdingId: 'h', paused: true }] }), { id: 'h', name: 'x', values: [] })).toBe(0)
  })
})
