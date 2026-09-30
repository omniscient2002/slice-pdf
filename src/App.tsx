import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { usePdfStore } from './store'
import { Navigation } from './components/Navigation'
import { ConfirmDialog } from './components/common/ConfirmDialog'
import { HelpModal } from './components/common/HelpModal'
import { SeoContent } from './components/SeoContent'
import { GuideView } from './components/GuideView'
import { LegalView } from './components/LegalView'
import { GuidesIndexView } from './components/GuidesIndexView'
import { FlowsView } from './components/FlowsView'
import { SafetyView } from './components/tools/SafetyView'
import { VaultView } from './components/VaultView'
import { mascot, useMascotStore } from './mascot'

// Lazy: keeps framer-motion (used by the mascot and the dashboard) out of the
// first-load bundle so tool/landing pages paint without it.
const Mascot = lazy(() => import('./components/mascot/Mascot').then((m) => ({ default: m.Mascot })))
const ToolSelector = lazy(() => import('./components/ToolSelector').then((m) => ({ default: m.ToolSelector })))
import { readPdfFromBytes } from './services/fileHelpers'
import { routeByPath, pageType } from './seo/routes'
import { useSeo } from './seo/useSeo'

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
  safety: { label: 'Safety' },
  vault: { label: 'Vault' },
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
  founder: lazy(() => import('./components/FounderView').then(m => ({ default: m.FounderView }))),
  guides: GuidesIndexView,
  flows: FlowsView,
  safety: lazy(() => import('./components/tools/SafetyView').then(m => ({ default: m.SafetyView }))),
  vault: VaultView
}

function ToolLoading() {
  const tool = usePdfStore((s) => s.activeTool)
  const meta = ToolMeta[tool]

  return (
    <div className="toolEmptyState">
      <div
        className="toolHero"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}
      >
        <div className="spin" style={{ color: 'var(--color-accent)' }}>
          <LoaderCircle size={36} strokeWidth={2} />
        </div>
        <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)', fontWeight: 500 }}>
          Loading {meta?.label || 'tool'}…
        </p>
      </div>
    </div>
  )
}

/**
 * Mounts the companion only once the page is idle, so its animation library
 * (framer-motion) never competes with first paint / LCP.
 */
function MascotMount() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (show) return
    // Reveal on the user's first interaction, or after a quiet period. Either
    // way the mascot's animation library stays off the critical load path.
    const reveal = () => setShow(true)
    const events: (keyof WindowEventMap)[] = ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart', 'focusin']
    events.forEach((e) => window.addEventListener(e, reveal, { once: true }))
    const timer = setTimeout(reveal, 6000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, reveal))
      clearTimeout(timer)
    }
  }, [show])

  if (!show) return null
  return (
    <Suspense fallback={null}>
      <Mascot />
    </Suspense>
  )
}

export default function App() {
  const activeTool = usePdfStore((s) => s.activeTool)
  const activePath = usePdfStore((s) => s.activePath)
  const files = usePdfStore((s) => s.files)
  const helpTool = usePdfStore((s) => s.helpTool)
  const closeHelp = usePdfStore((s) => s.closeHelp)

  const route = routeByPath(activePath)
  useSeo(route)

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

  // Back/forward navigation: the URL path is the source of truth.
  useEffect(() => {
    const handlePopState = () => {
      usePdfStore.getState().setRoute(window.location.pathname)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Keep the address bar in sync with the active route.
  useEffect(() => {
    if (window.location.pathname !== activePath) {
      window.history.pushState(null, '', activePath)
    }
  }, [activePath])

  // Companion: greeting on open (first visit is handled by the intro UI).
  useEffect(() => {
    if (useMascotStore.getState().seenIntro) {
      mascot.emit({ event: 'RETURNING_VISIT' })
    }
  }, [])

  // Companion: context-aware page entrance.
  const mascotPrevPath = useRef(activePath)
  useEffect(() => {
    if (mascotPrevPath.current === activePath) return
    mascotPrevPath.current = activePath
    mascot.emit({ event: 'PAGE_ENTER', context: { path: activePath, tool: activeTool } })
  }, [activePath, activeTool])

  // Companion: long-idle awareness (fires once per idle period).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const onIdle = () => mascot.emit({ event: 'LONG_IDLE' })
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(onIdle, 75000)
    }
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [])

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
        usePdfStore.getState().navigateTool('split')
        usePdfStore.setState({ activeId: id })
      } catch (e) {
        console.error('Failed to load shared PDF', e)
      }
    }
    window.addEventListener('android-share-pdf', handler)
    return () => window.removeEventListener('android-share-pdf', handler)
  }, [])

  const ActiveComponent = ToolViews[activeTool]
  const routeKind = pageType(route)
  const isGuide = routeKind === 'guide' || routeKind === 'editorial'
  const isLegal = routeKind === 'legal'

  /*
   * Start every route at the top.
   *
   * This app does its own routing, so the browser never performs a navigation
   * and never resets the scroll position for it. Moving from the tool grid —
   * which is thousands of pixels tall — to a tool therefore left that tool
   * showing from wherever the previous page happened to be scrolled to, which
   * reads as a page that failed to render its top.
   *
   * Skipped on the very first render: that is a fresh load or a reload, where
   * the browser restoring the reading position is what the reader asked for.
   */
  const isFirstRender = useRef(true)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [activePath])

  return (
    <main className="app">
      <ConfirmDialog />
      <HelpModal toolId={helpTool} onClose={closeHelp} />
      <Navigation />

      <div className="mainContent">
        <Suspense fallback={<ToolLoading />}>
          {/* CSS route fade (no framer-motion) so the app shell stays lightweight. */}
          <div
            key={activePath}
            className="routeFade"
            style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', flex: 1 }}
          >
            {isGuide ? (
              <GuideView route={route} />
            ) : isLegal ? (
              <LegalView route={route} />
            ) : ActiveComponent ? (
              <ActiveComponent />
            ) : (
              <div className="toolEmptyState">
                <div className="toolHero">
                  <h2>Coming Soon</h2>
                  <p>This tool is currently under construction in the next phase.</p>
                </div>
              </div>
            )}
          </div>
        </Suspense>
      </div>

      {!isGuide && !isLegal && <SeoContent route={route} />}

      {/* The batch scanner is a full-screen capture overlay. The companion
          floated over its bottom-right controls and swallowed taps on "Done"
          (the mascot button sat directly on top of it at desktop sizes). */}
      {activeTool !== 'batchScan' && <MascotMount />}
    </main>
  )
}
