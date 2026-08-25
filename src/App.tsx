import { useEffect, lazy, Suspense } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { LoaderCircle } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { usePdfStore } from './store'
import { Navigation } from './components/Navigation'
import { ToolSelector } from './components/ToolSelector'
import { ConfirmDialog } from './components/common/ConfirmDialog'
import { HelpModal } from './components/common/HelpModal'
import { useReducedMotion } from './hooks/useReducedMotion'
import { readPdfFromBytes } from './services/fileHelpers'
import type { ToolId } from './types'

const ToolMeta: Record<string, { label: string }> = {
  split: { label: 'Split' },
  merge: { label: 'Merge' },
  organize: { label: 'Organize' },
  convert: { label: 'Convert' },
  scan: { label: 'Scan & OCR' },
  edit: { label: 'Edit' },
  security: { label: 'Protect' },
  forms: { label: 'Sign & Forms' },
  stamps: { label: 'Stamps' },
  compress: { label: 'Compress' },
  crop: { label: 'Crop' },
  repair: { label: 'Repair' },
  meta: { label: 'Metadata' },
  batchScan: { label: 'Batch Scan' },
  founder: { label: 'About' },
}

const ToolViews: Record<string, React.ComponentType> = {
  dashboard: ToolSelector,
  split: lazy(() => import('./components/tools/SplitView').then(m => ({ default: m.SplitView }))),
  merge: lazy(() => import('./components/tools/MergeView').then(m => ({ default: m.MergeView }))),
  organize: lazy(() => import('./components/tools/OrganizeView').then(m => ({ default: m.OrganizeView }))),
  convert: lazy(() => import('./components/tools/ConvertView').then(m => ({ default: m.ConvertView }))),
  scan: lazy(() => import('./components/tools/ScanOcrView').then(m => ({ default: m.ScanOcrView }))),
  edit: lazy(() => import('./components/tools/EditAnnotateView').then(m => ({ default: m.EditAnnotateView }))),
  security: lazy(() => import('./components/tools/ProtectView').then(m => ({ default: m.ProtectView }))),
  forms: lazy(() => import('./components/tools/SignView').then(m => ({ default: m.SignView }))),
  stamps: lazy(() => import('./components/tools/StampsView').then(m => ({ default: m.StampsView }))),
  compress: lazy(() => import('./components/tools/CompressView').then(m => ({ default: m.CompressView }))),
  crop: lazy(() => import('./components/tools/CropView').then(m => ({ default: m.CropView }))),
  repair: lazy(() => import('./components/tools/RepairView').then(m => ({ default: m.RepairView }))),
  meta: lazy(() => import('./components/tools/MetaView').then(m => ({ default: m.MetaView }))),
  batchScan: lazy(() => import('./components/tools/BatchScanCompressView').then(m => ({ default: m.BatchScanCompressView }))),
  help: lazy(() => import('./components/HelpView').then(m => ({ default: m.HelpView }))),
  founder: lazy(() => import('./components/FounderView').then(m => ({ default: m.FounderView })))
}

function ToolLoading() {
  const tool = usePdfStore((s) => s.activeTool)
  const meta = ToolMeta[tool]

  return (
    <div className="toolEmptyState">
      <motion.div
        className="toolHero"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}
      >
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
          style={{ color: 'var(--color-accent)' }}
        >
          <LoaderCircle size={36} strokeWidth={2} />
        </motion.div>
        <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)', fontWeight: 500 }}>
          Loading {meta?.label || 'tool'}…
        </p>
      </motion.div>
    </div>
  )
}

export default function App() {
  const activeTool = usePdfStore((s) => s.activeTool)
  const files = usePdfStore((s) => s.files)
  const helpTool = usePdfStore((s) => s.helpTool)
  const closeHelp = usePdfStore((s) => s.closeHelp)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (files.length > 0) {
        e.preventDefault()
        e.returnValue = '' // Chrome requires returnValue to be set
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [files.length])

  useEffect(() => {
    let lastHash: string | null = null
    const handlePopState = () => {
      const rawHash = window.location.hash
      if (rawHash === lastHash) return
      lastHash = rawHash
      const hash = rawHash.replace(/^#\/?/, '')
      const parts = hash.split('/')
      const requested = parts[0] || 'dashboard'
      const tool: ToolId = requested in ToolViews ? (requested as ToolId) : 'dashboard'
      const isWorkspace = parts[1] === 'workspace'

      usePdfStore.setState({ activeTool: tool })
      
      const store = usePdfStore.getState()
      if (!isWorkspace && store.files.length > 0) {
        usePdfStore.setState({ files: [], activeId: null, points: {}, results: [] })
      }
    }
    
    if (window.location.hash) {
      handlePopState()
    } else {
      window.history.replaceState(null, '', '#/')
    }
    
    window.addEventListener('popstate', handlePopState)
    window.addEventListener('hashchange', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('hashchange', handlePopState)
    }
  }, [])

  // Sync state to URL
  useEffect(() => {
    const isWorkspace = files.length > 0
    let newHash = activeTool === 'dashboard' ? '#/' : `#${activeTool}`
    if (isWorkspace && activeTool !== 'dashboard') {
      newHash += '/workspace'
    }
    if (window.location.hash !== newHash) {
      window.history.pushState(null, '', newHash)
    }
  }, [activeTool, files.length])

  const requestConfirm = usePdfStore((s) => s.requestConfirm)

  // Global Escape shortcut to go back to dashboard
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Let open modals (confirm/help) handle Escape themselves.
      const state = usePdfStore.getState()
      if (state.confirm || state.helpTool) return
      if (activeTool === 'dashboard') return
      // Don't trigger if typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (files.length > 0) {
        requestConfirm({
          title: 'Unsaved work',
          message: 'Pressing Escape will clear all loaded files. Continue?',
          confirmLabel: 'Continue',
          onConfirm: () => usePdfStore.getState().setTool('dashboard')
        })
      } else {
        usePdfStore.getState().setTool('dashboard')
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [activeTool, files.length, requestConfirm])

  // Android hardware back button: confirm before discarding unsaved work, exit from dashboard
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let cancelled = false
    let removeListener: (() => void) | undefined
    async function initBackButton() {
      try {
        const { App } = await import('@capacitor/app')
        const listener = await App.addListener('backButton', () => {
          if (cancelled) return
          const state = usePdfStore.getState()

          // On dashboard with no active work -> exit the app per Android convention
          if (state.activeTool === 'dashboard') {
            App.exitApp()
            return
          }

          // If there are loaded files (or an in-progress batch scan), ask before discarding
          const hasBatchWork = state.activeTool === 'batchScan' &&
            (state.batchScan.currentPages.length > 0 || state.batchScan.stagedDocs.length > 0)
          if (state.files.length > 0 || hasBatchWork) {
            state.requestConfirm({
              title: 'Unsaved work',
              message: 'Going back will clear all loaded files. Continue?',
              confirmLabel: 'Continue',
              onConfirm: () => usePdfStore.getState().setTool('dashboard')
            })
          } else {
            usePdfStore.setState({ activeTool: 'dashboard' })
          }
        })
        removeListener = () => {
          cancelled = true
          listener.remove()
        }
      } catch (e) {
        console.error('Failed to attach back button listener', e)
      }
    }
    initBackButton()
    return () => {
      cancelled = true
      removeListener?.()
    }
  }, [])

  // Handle "Share → Slice" PDF intents from Android
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const handler = async (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (!detail?.path || !detail?.name) return
      try {
        const { Filesystem, Directory } = await import('@capacitor/filesystem')
        const { readFile } = Filesystem
        const result = await readFile({ path: detail.path, directory: Directory.Cache })
        const bytes = Uint8Array.from(atob(result.data as string), c => c.charCodeAt(0))
        const file = new File([bytes as unknown as BlobPart], detail.name, { type: 'application/pdf' })
        const pages = await readPdfFromBytes(bytes.buffer)
        const id = crypto.randomUUID()
        usePdfStore.getState().add([{ id, file, name: detail.name, pages, size: bytes.length, status: 'ready', bytes: bytes.buffer }])
        usePdfStore.setState({ activeTool: 'split', activeId: id })
      } catch (e) {
        console.error('Failed to load shared PDF', e)
      }
    }
    window.addEventListener('android-share-pdf', handler)
    return () => window.removeEventListener('android-share-pdf', handler)
  }, [])

  const ActiveComponent = ToolViews[activeTool]

  return (
    <main className="app">
      <ConfirmDialog />
      <HelpModal toolId={helpTool} onClose={closeHelp} />
      <Navigation />

      <div className="mainContent">
        <Suspense fallback={<ToolLoading />}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTool}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
              transition={reducedMotion ? { duration: 0.1 } : { duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', flex: 1 }}
            >
              {ActiveComponent ? <ActiveComponent /> : (
                <div className="toolEmptyState">
                  <div className="toolHero">
                    <h2>Coming Soon</h2>
                    <p>This tool is currently under construction in the next phase.</p>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </Suspense>
      </div>
    </main>
  )
}
