import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { loadPages } from './app/router'
import { applyLook, getPreferences } from './app/preferences'
import { startTexts } from './i18n'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root')

// Before the first picture, so that nothing changes colour in front of the person.
applyLook(getPreferences())
await startTexts(getPreferences().language)
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
loadPages()
