import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { Toaster } from 'sonner'
import App from './App'
import './styles.css'

registerSW({ immediate: true })
createRoot(document.getElementById('root')!).render(<StrictMode><App /><Toaster theme="dark" richColors closeButton duration={1000} /></StrictMode>)
