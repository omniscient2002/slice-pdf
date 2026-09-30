import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { Toaster } from 'sonner'
import { BrowserRouter } from 'react-router-dom'
import { usePdfStore } from './store'
import App from './App'
import './styles/index.css'

// Self-host fonts so the app works offline and never phones home.
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/jetbrains-mono/400.css'

function AppWrapper() {
  const theme = usePdfStore((s) => s.theme)
  return (
    <>
      <App />
      <Toaster
        theme={theme}
        richColors
        closeButton
        position="top-center"
        duration={4000}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)'
        }}
      />
    </>
  )
}

import { ErrorBoundary } from './components/ErrorBoundary'

registerSW({ immediate: true })
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AppWrapper />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
)
