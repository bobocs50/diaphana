import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/figtree/300.css'
import '@fontsource/figtree/400.css'
import '@fontsource/figtree/500.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/patrick-hand/400.css'
import './styles/tokens.css'
import './styles/palette.css'
import './styles/hud.css'
import './styles/light.css'
import './styles/base.css'
import App from './App.tsx'
import { STATIC_DEMO } from './static/flag'
import { installDemoApi } from './static/demoApi'
import { DemoNotice } from './static/DemoNotice'

// The GitHub Pages build has no server: /api answers come from the browser, and the notice says no AI runs (static/).
if (STATIC_DEMO) installDemoApi()

// ?knee=drag opens the knee drag prototype on its own; without it the stage is exactly as before.
const root = createRoot(document.getElementById('root')!)
if (window.location.pathname === '/waitlist' || window.location.pathname === '/waitlist/') {
  document.title = 'Join the waitlist | Diaphana'
  import('./waitlist/WaitlistPage').then(({ WaitlistPage }) =>
    root.render(
      <StrictMode>
        <WaitlistPage />
      </StrictMode>,
    ),
  )
} else if (new URLSearchParams(window.location.search).get('knee') === 'drag') {
  import('./kneedrag/KneeDragPage').then(({ KneeDragPage }) =>
    root.render(
      <StrictMode>
        <KneeDragPage />
      </StrictMode>,
    ),
  )
} else {
  root.render(
    <StrictMode>
      <App />
      {STATIC_DEMO && <DemoNotice />}
    </StrictMode>,
  )
}
