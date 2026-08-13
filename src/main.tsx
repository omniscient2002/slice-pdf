import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { Toaster } from 'sonner'
import App from './App'
import './styles.css'

// Polyfill for mobile local network testing over HTTP
if (typeof window !== 'undefined') {
  try {
    if (!window.crypto) (window as any).crypto = {}
    if (!window.crypto.randomUUID) {
      window.crypto.randomUUID = () => {
        return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c: any) =>
          (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
        ) as any
      }
    }
    // Fallback for getRandomValues if completely missing (e.g. very old browsers)
    if (!window.crypto.getRandomValues) {
      window.crypto.getRandomValues = (arr: any) => {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256)
        return arr
      }
    }
  } catch (e) {
    console.warn("Could not polyfill crypto:", e);
  }
}

import { ErrorBoundary } from './components/ErrorBoundary'

registerSW({ immediate: true })
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <Toaster theme="dark" richColors closeButton duration={1000} />
    </ErrorBoundary>
  </StrictMode>
)
