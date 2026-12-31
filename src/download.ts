import type { Data } from './types'
import { today } from './dates'
import { entryTitle } from './screens/Activity'

export const saveFile = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export const backup = (d: Data) => saveFile(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }), `two-pockets-backup-${today()}.json`)

export const csv = (d: Data) => {
  // A leading = + - @ would run as a formula in spreadsheet apps.
  const cell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`
  const lines = [...d.entries].sort((a, b) => (a.date < b.date ? -1 : 1)).map((e) => {
    const category = d.categories.find((c) => c.id === e.categoryId)?.name ?? entryTitle(d, { ...e, note: undefined }).title
    return [e.date, e.pocket, e.kind, cell(category), (e.amount / 100).toFixed(2), cell(e.note ?? '')].join(',')
  })
  saveFile(new Blob(['\ufeff' + ['date,pocket,type,category,amount,note', ...lines].join('\r\n')], { type: 'text/csv' }), `two-pockets-${today()}.csv`)
}
