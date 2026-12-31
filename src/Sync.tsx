import { useState } from 'react'
import { connect, disconnect, onMac, syncNow, useSync } from './store'
import { Field } from './ui'

const KEY_URL = 'https://github.com/settings/personal-access-tokens/new?name=Two+Pockets&description=Lets+Two+Pockets+sync&contents=write&expires_in=366'
// On <owner>.github.io the owner is known, which saves typing on a phone.
const guess = location.hostname.endsWith('.github.io') ? `${location.hostname.split('.')[0]}/two-pockets-data` : ''

export const SyncLine = () => {
  const s = useSync()
  if (s.state === 'off') return null
  const text = s.state === 'syncing' ? 'Syncing…' : s.state === 'ok' ? `Synced at ${new Date(s.at!).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : s.state === 'offline' ? 'Offline. Changes are saved here and will sync later.' : 'Not syncing'
  return <p className="sync-line" data-state={s.state} role="status">{text}</p>
}

export const ConnectForm = () => {
  const [repo, setRepo] = useState(guess)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form className="connect" onSubmit={async (e) => {
      e.preventDefault()
      const name = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git|\/)$/, '')
      if (!/^[\w.-]+\/[\w.-]+$/.test(name)) return setError('Enter the repository as owner/name.')
      if (!key.trim()) return setError('Paste your access key.')
      setBusy(true); setError('')
      try { await connect(name, key.trim()); setKey('') } catch (x) { setError((x as Error).message) }
      setBusy(false)
    }}>
      <ol>
        <li><a href={KEY_URL} target="_blank" rel="noreferrer">Create an access key on GitHub</a> and sign in if asked.</li>
        <li>Under “Repository access”, choose “Only select repositories” and pick your private data repository{guess && <> (<b>two-pockets-data</b>)</>}.</li>
        <li>Press “Generate token”, copy it and paste it here.</li>
      </ol>
      <Field label="Private repository"><input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="your-name/two-pockets-data" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></Field>
      <Field label="Access key" hint="Stored only on this device and sent only to GitHub."><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="github_pat_…" /></Field>
      <p className="error" role="alert">{error}</p>
      <button className="primary" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button>
    </form>
  )
}

export const SyncSection = () => {
  const s = useSync()
  return (
    <section><h2>Sync between devices</h2>
      {s.state === 'off' ? onMac()
        ? <p className="hint">Syncing is not set up for this Mac. See “Syncing” in the README.</p>
        : <><p className="hint">See the same data on your phone and computer. It is kept in a private GitHub repository that only you can open.</p><ConnectForm /></>
        : <>
          <p className="hint">Connected to {s.repo}. Changes are sent a few seconds after you make them, and the app checks for changes from other devices while it is open.</p>
          <SyncLine />
          {s.message && s.state === 'error' && <p className="error" role="alert">{s.message}</p>}
          <div className="buttons"><button disabled={s.state === 'syncing'} onClick={() => void syncNow()}>Sync now</button>
            {!onMac() && <button onClick={() => { if (confirm('Stop syncing on this device? Your data stays here and in the repository.')) disconnect() }}>Disconnect</button>}</div>
        </>}
    </section>
  )
}
