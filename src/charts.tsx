import { useState } from 'react'
import type { Pocket } from './types'
import { showMonth, showMonthShort } from './dates'
import { amount } from './money'
import { useWidth } from './ui'

const niceMax = (v: number) => {
  if (v <= 0) return 10000
  const p = 10 ** Math.floor(Math.log10(v))
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((x) => x >= v)!
}

/** Spending per month, with the everyday average as a reference line. */
export const MonthBars = ({ rows, pocket, average, currency }: { rows: { month: string; value: number }[]; pocket: Pocket; average?: number; currency: string }) => {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const h = 210, left = 46, bottom = 26, top = 22
  const max = niceMax(Math.max(...rows.map((r) => r.value), average ?? 0))
  const y = (v: number) => top + (h - top - bottom) * (1 - Math.max(v, 0) / max)
  const step = (width - left) / rows.length
  const bar = Math.min(44, step * 0.62)
  const every = Math.ceil(34 / step)
  const labels = step >= 48
  return (
    <div ref={ref} className="chart" data-pocket={pocket}>
      <svg width={width} height={h} role="img" aria-label={`Spending per month: ${rows.map((r) => `${showMonth(r.month)} ${amount(r.value)}`).join(', ')}`} onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((t) => <g key={t}><line className="grid" x1={left} x2={width} y1={y(max * t)} y2={y(max * t)} /><text className="tick" x={left - 8} y={y(max * t) + 4} textAnchor="end">{amount(max * t, false)}</text></g>)}
        {rows.map((r, i) => {
          const x = left + step * i + (step - bar) / 2, top0 = y(r.value), height = y(0) - top0, rad = Math.min(4, height)
          return (
            <g key={r.month} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={left + step * i} y={0} width={step} height={h} fill="transparent" />
              {height > 0 && <path className="bar" opacity={hover === null || hover === i ? 1 : 0.45} d={`M${x} ${y(0)}V${top0 + rad}q0 ${-rad} ${rad} ${-rad}h${bar - 2 * rad}q${rad} 0 ${rad} ${rad}V${y(0)}z`} />}
              {i % every === 0 && <text className="tick" x={x + bar / 2} y={h - 6} textAnchor="middle">{showMonthShort(r.month)}</text>}
            </g>
          )
        })}
        {!!average && rows.length > 1 && <line className="average" x1={left} x2={width} y1={y(average)} y2={y(average)} />}
        {labels && rows.map((r, i) => r.value > 0 && <text key={r.month} className="value" x={left + step * (i + 0.5)} y={y(r.value) - 6} textAnchor="middle">{amount(r.value, false)}</text>)}
      </svg>
      {hover !== null && rows[hover] && <div className="tip" style={{ left: Math.min(Math.max(left + step * (hover + 0.5), 80), width - 80), top: 0 }}><strong>{currency} {amount(rows[hover].value)}</strong>{showMonth(rows[hover].month)}</div>}
      {!!average && rows.length > 1 && <p className="legend"><i className="dash" />Usual month, without one-offs: {currency} {amount(average, false)}</p>}
    </div>
  )
}

/** Balance at the end of each month, optionally against a dashed reference line. */
export const BalanceLine = ({ rows, pocket, currency, reference, label = 'Balance' }: { rows: { month: string; value: number }[]; pocket: Pocket; currency: string; reference?: { label: string; values: number[] }; label?: string }) => {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const h = 180, left = 46, right = 14, bottom = 26, top = 14
  const max = niceMax(Math.max(...rows.map((r) => r.value), ...(reference?.values ?? [])))
  const low = Math.min(0, ...rows.map((r) => r.value))
  const min = low < 0 ? -niceMax(-low) : 0
  const y = (v: number) => top + (h - top - bottom) * (1 - (v - min) / (max - min))
  const x = (i: number) => left + 14 + (rows.length === 1 ? 0 : ((width - left - right - 14) * i) / (rows.length - 1))
  const step = rows.length > 1 ? x(1) - x(0) : width
  const every = Math.ceil(34 / step)
  const move = (clientX: number, el: Element) => setHover(Math.max(0, Math.min(rows.length - 1, Math.round((clientX - el.getBoundingClientRect().left - x(0)) / step))))
  return (
    <div ref={ref} className="chart" data-pocket={pocket}>
      <svg width={width} height={h} role="img" aria-label={`${label} at month end: ${rows.map((r) => `${showMonth(r.month)} ${amount(r.value)}`).join(', ')}`} onPointerMove={(e) => move(e.clientX, e.currentTarget)} onPointerLeave={() => setHover(null)}>
        {[...new Set([min, 0, max])].map((t) => <g key={t}><line className="grid" x1={left} x2={width} y1={y(t)} y2={y(t)} /><text className="tick" x={left - 8} y={y(t) + 4} textAnchor="end">{amount(t, false)}</text></g>)}
        {hover !== null && <line className="cross" x1={x(hover)} x2={x(hover)} y1={top} y2={h - bottom} />}
        {reference && <polyline className="reference" points={reference.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />}
        <polyline className="line" points={rows.map((r, i) => `${x(i)},${y(r.value)}`).join(' ')} />
        {rows.map((r, i) => <g key={r.month}>{(hover === i || rows.length <= 12) && <circle className="dot" cx={x(i)} cy={y(r.value)} r={hover === i ? 5.5 : 4} />}{i % every === 0 && <text className="tick" x={x(i)} y={h - 6} textAnchor="middle">{showMonthShort(r.month)}</text>}</g>)}
      </svg>
      {hover !== null && rows[hover] && <div className="tip" style={{ left: Math.min(Math.max(x(hover), 80), width - 80), top: 0 }}><strong>{currency} {amount(rows[hover].value)}</strong>end of {showMonth(rows[hover].month)}{reference && <span>{reference.label}: {amount(reference.values[hover])}</span>}</div>}
      {reference && <p className="legend"><i className="solid" />{label}<i className="dash" />{reference.label}</p>}
    </div>
  )
}
