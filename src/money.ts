/** 123456 -> "1'234.56" (plain ASCII so it is safe in the PDF fonts too). */
export const amount = (cents: number, decimals = true) => {
  const v = decimals ? Math.abs(Math.round(cents)) : Math.round(Math.abs(cents) / 100) * 100
  const whole = String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+$)/g, "'")
  const s = decimals ? `${whole}.${String(v % 100).padStart(2, '0')}` : whole
  return cents < 0 && v > 0 ? `-${s}` : s
}

/** Reads what someone types into an amount field, including small sums such as `2*3.90+11`. */
export const parseAmount = (raw: string): number | null => {
  const s = raw.replace(/['’\s]/g, '').replace(/,/g, '.').replace(/[×x]/gi, '*')
  if (!/^-?\d*\.?\d+\.?([+\-*]\d*\.?\d+\.?)*$/.test(s) && !/^-?\d+\.$/.test(s)) return null
  let total = 0
  for (const term of s.match(/[+-]?[^+-]+/g) ?? []) {
    const neg = term.startsWith('-')
    total += term.replace(/^[+-]/, '').split('*').reduce((a, b) => a * Number(b), 1) * (neg ? -1 : 1)
  }
  const cents = Math.round(total * 100 + (total < 0 ? -1e-6 : 1e-6))
  return Number.isSafeInteger(cents) ? cents : null
}
