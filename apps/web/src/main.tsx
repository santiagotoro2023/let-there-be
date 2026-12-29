import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { loadTheRest } from './app/later'
import { keepPreferences } from './app/keep'
import { applyLook, getPreferences } from './app/preferences'
import { getSession, loadSession } from './app/session'
import { startTexts } from './i18n'
import { resumeSetup } from './pages/setup/state'
import { watchHands } from './server/idle'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root')

// Before the first picture, so that nothing changes colour in front of the person.
applyLook(getPreferences())
watchHands()
await Promise.all([
  startTexts(getPreferences().language),
  // Without an answer the page says so and goes on asking.
  loadSession().catch(() => undefined),
])
keepPreferences()
applyLook(getPreferences())
resumeSetup(getSession())
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
loadTheRest()
