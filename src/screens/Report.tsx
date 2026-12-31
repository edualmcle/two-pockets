import { useState } from 'react'
import type { Data } from '../types'
import type { Lang } from '../report'
import { showDate, today } from '../dates'
import { saveFile } from '../download'
import { Dialog, LensPicker, Segmented, defaultLens, lensRange } from '../ui'

const LANG_KEY = 'two-pockets-report-lang'

export const ReportDialog = ({ data, onClose, notify }: { data: Data; onClose: () => void; notify: (m: string) => void }) => {
  const [lens, setLens] = useState(() => defaultLens(data))
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem(LANG_KEY) === 'es' ? 'es' : 'en'))
  const [parts, setParts] = useState({ forecast: true, entries: false, personal: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const range = lensRange(data, lens)
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] })

  const make = async (share: boolean) => {
    setBusy(true); setError('')
    try {
      const { buildReport } = await import('../report')
      const doc = buildReport(data, { range, lang, title: data.cycles.find((c) => c.id === lens.id)?.name ?? '', ...parts })
      const name = `${lang === 'es' ? 'finanzas' : 'finances'}-${range.start}-${range.end > today() ? today() : range.end}.pdf`
      const blob = doc.output('blob')
      if (share) await navigator.share({ files: [new File([blob], name, { type: 'application/pdf' })] })
      else { saveFile(blob, name); notify('Report saved to your downloads') }
      onClose()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(share ? 'Sharing did not work here. Download the PDF and attach it instead.' : 'The PDF could not be made. Try a different period.')
    } finally { setBusy(false) }
  }
  const check = (key: keyof typeof parts, label: string, hint: string) => (
    <label className="check-row"><input type="checkbox" checked={parts[key]} onChange={(e) => setParts({ ...parts, [key]: e.target.checked })} /><span>{label}<small>{hint}</small></span></label>
  )
  return (
    <Dialog title="Report for your parents" onClose={onClose}>
      <div className="form" data-pocket="study">
        <LensPicker data={data} lens={lens} onChange={setLens} />
        <p className="hint">{showDate(range.start)} to {showDate(range.end)}. Always includes your study balance, spending per month and categories.</p>
        <div className="field"><span>Language</span><Segmented label="Language" value={lang} options={[['en', 'English'], ['es', 'Español']]} onChange={(l) => { setLang(l); localStorage.setItem(LANG_KEY, l) }} /></div>
        <div>
          {check('forecast', 'What is needed next', 'The amount from your Plan, with the calculation')}
          {check('entries', 'Every study entry', 'Including your notes')}
          {check('personal', 'Personal money too', 'Off unless you want them to see it')}
        </div>
        <p className="error" role="alert">{error}</p>
        <footer>{canShare && <button disabled={busy} onClick={() => make(true)}>Share…</button>}<button className="primary" disabled={busy} onClick={() => make(false)}>{busy ? 'Preparing…' : 'Download PDF'}</button></footer>
      </div>
    </Dialog>
  )
}
