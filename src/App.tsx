import { useCallback, useEffect, useRef, useState } from 'react'
import type { Data } from './types'
import { eraseDevice, onMac, setData, update, useData, useSaveFailed, useSync, validate } from './store'
import { ConnectForm, SyncLine } from './Sync'
import { logDue } from './calc'
import { emptyData } from './defaults'
import { sampleData } from './sample'
import { Icon } from './ui'
import { checkAllLinks } from './source'
import { EntryDialog, type EntrySeed } from './EntryDialog'
import { Home } from './screens/Home'
import { Activity } from './screens/Activity'
import { Insights } from './screens/Insights'
import { PlanScreen } from './screens/Plan'
import { Invest } from './screens/Invest'
import { Settings } from './screens/Settings'
import { Repeating, repeatName } from './screens/Repeating'
import { ReportDialog } from './screens/Report'

const tabs = [['home', 'Home', 'home'], ['activity', 'Activity', 'list'], ['insights', 'Insights', 'chart'], ['plan', 'Plan', 'plan'], ['invest', 'Invest', 'invest']] as const
type Tab = (typeof tabs)[number][0] | 'settings' | 'repeating'

export interface ScreenProps { data: Data; add: (seed: EntrySeed) => void; report: () => void; go: (t: string) => void; notify: (m: string, undo?: () => void) => void }

const readHash = (): Tab => {
  const h = location.hash.slice(1)
  return h === 'settings' || h === 'repeating' || tabs.some(([t]) => t === h) ? (h as Tab) : 'home'
}

export const readBackup = async (file: File) => validate(JSON.parse(await file.text().catch(() => '')))

export const App = () => {
  const data = useData()
  const saveFailed = useSaveFailed()
  const sync = useSync()
  const [tab, setTab] = useState<Tab>(readHash)
  const [seed, setSeed] = useState<EntrySeed | null>(null)
  const [reporting, setReporting] = useState(false)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const timer = useRef(0)
  const notify = useCallback((text: string, undo?: () => void) => { setToast({ text, undo }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), undo ? 7000 : 3500) }, [])
  const go = (t: string) => { location.hash = t }

  useEffect(() => {
    const f = () => { setTab(readHash()); scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  // Runs after every change too, so a link that arrives from another device is read soon.
  useEffect(checkAllLinks, [data?.holdings])
  useEffect(() => {
    const t = setInterval(checkAllLinks, 10 * 60e3)
    document.addEventListener('visibilitychange', checkAllLinks)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', checkAllLinks) }
  }, [])

  // Adds automatic entries. With syncing on, only right after a sync: another device may have added, changed or stopped them.
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const again = () => setTick((n) => n + 1)
    const t = setInterval(again, 60e3)
    document.addEventListener('visibilitychange', again)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again) }
  }, [])
  useEffect(() => {
    if (!data || document.hidden || !(sync.state === 'off' || (sync.state === 'ok' && Date.now() - (sync.at ?? 0) < 60e3))) return
    const next = logDue(data)
    if (next === data) return
    const had = new Set(data.entries.map((e) => e.id)), added = next.entries.filter((e) => !had.has(e.id))
    setData(next)
    if (!added.length) return
    const names = [...new Set(added.map((e) => repeatName(data, data.recurring.find((r) => e.id === `${r.id}-${e.date}`)!)))]
    notify(names.length > 2 ? `${added.length} repeating entries added` : `Added: ${names.join(', ')}`, () => { const ids = new Set(added.map((e) => e.id)); update((d) => ({ ...d, entries: d.entries.filter((e) => !ids.has(e.id)) })) })
  }, [data, sync, tick, notify])

  if (!data) return <Welcome />
  const props: ScreenProps = { data, add: setSeed, report: () => setReporting(true), go, notify }
  const nav = tabs.map(([id, label, icon]) => <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></a>)

  return (
    <div className="shell">
      <aside>
        <a className="brand" href="#home"><img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" width="30" height="30" />Two Pockets</a>
        <button className="primary add-wide" onClick={() => setSeed({ pocket: 'study' })}><Icon name="plus" size={18} />Add entry</button>
        <nav aria-label="Main">{nav}</nav>
        <div className="aside-foot"><SyncLine /></div>
        <a className="settings-link" href="#settings" aria-current={tab === 'settings' ? 'page' : undefined}><Icon name="gear" /><span>Settings</span></a>
      </aside>
      <main>
        <div className="topbar"><a className="brand" href="#home"><img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" width="26" height="26" />Two Pockets</a><a className="icon-button" href="#settings" aria-label="Settings"><Icon name="gear" /></a></div>
        {saveFailed && <div className="banner bad" role="alert">{onMac() ? 'The last change is not saved yet, because Two Pockets is not running on this Mac. Open the app again and keep this page open.' : 'Your browser refused to save the last change. Download a backup in Settings before closing this page.'}</div>}
        {sync.state === 'error' && tab !== 'settings' && <div className="banner bad" role="alert"><span>{sync.message}</span><button onClick={() => go('settings')}>Open settings</button></div>}
        {data.sample && <div className="banner"><span>You are looking at made-up sample data.</span><button onClick={() => { eraseDevice(); go('home') }}>Clear it and start</button></div>}
        {tab === 'home' && <Home {...props} />}
        {tab === 'activity' && <Activity {...props} />}
        {tab === 'insights' && <Insights {...props} />}
        {tab === 'plan' && <PlanScreen {...props} />}
        {tab === 'invest' && <Invest {...props} />}
        {tab === 'repeating' && <Repeating {...props} />}
        {tab === 'settings' && <Settings {...props} />}
      </main>
      <nav className="bottom" aria-label="Main">{nav}</nav>
      <button className="fab" aria-label="Add entry" onClick={() => setSeed({ pocket: 'study' })}><Icon name="plus" size={26} /></button>
      {seed && <EntryDialog data={data} seed={seed} onClose={() => setSeed(null)} notify={notify} />}
      {reporting && <ReportDialog data={data} onClose={() => setReporting(false)} notify={notify} />}
      <div className="toast" role="status" data-show={!!toast}>{toast?.text}{toast?.undo && <button onClick={() => { toast.undo!(); setToast(null) }}>Undo</button>}</div>
    </div>
  )
}

const Welcome = () => {
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState(false)
  const sync = useSync()
  return (
    <main className="welcome">
      <img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" width="72" height="72" />
      <h1>Two Pockets</h1>
      <p>Keep the money your family sends for your studies apart from your own. See how long each lasts, and send home a clear report.</p>
      {sync.state !== 'off' && <SyncLine />}
      {connecting ? <><ConnectForm /><button onClick={() => setConnecting(false)}>Back</button></> : <div className="stack">
        <button className="primary" onClick={() => setData(emptyData())}>Start fresh</button>
        {!onMac() && <button onClick={() => setConnecting(true)}>Sync with my other devices</button>}
        <label className="button">Load a backup file<input type="file" accept=".json,application/json" className="visually-hidden" onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          try { setData(await readBackup(f)) } catch (x) { setError(x instanceof SyntaxError ? 'This file is not a Two Pockets backup.' : (x as Error).message) }
        }} /></label>
        <button onClick={() => setData(sampleData())}>Look around with sample data</button>
      </div>}
      <p className="error" role="alert">{error}</p>
      <small>No account. {onMac() ? 'What you enter is stored in a file on this Mac.' : 'What you enter is stored only in this browser, unless you turn on syncing.'}</small>
    </main>
  )
}
