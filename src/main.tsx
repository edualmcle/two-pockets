import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import './styles.css'
import { App } from './App'
import { getBootError, start } from './store'

const root = createRoot(document.getElementById('root')!)
void start().then(() => {
  const error = getBootError()
  root.render(<StrictMode>{error ? <main className="welcome"><h1>Your data could not be opened</h1><p>{error}</p><p>Nothing was changed or overwritten.</p></main> : <App />}</StrictMode>)
})
