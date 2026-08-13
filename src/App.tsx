import { useEffect, lazy, Suspense } from 'react'
import { usePdfStore } from './store'
import { Navigation } from './components/Navigation'
import { ToolSelector } from './components/ToolSelector'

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
  help: lazy(() => import('./components/HelpView').then(m => ({ default: m.HelpView })))
}

export default function App() {
  const activeTool = usePdfStore((s) => s.activeTool)
  const files = usePdfStore((s) => s.files)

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
    const handlePopState = () => {
      const hash = window.location.hash.replace('#', '')
      const parts = hash.split('/')
      const tool = (parts[0] || 'dashboard') as any
      const isWorkspace = parts[1] === 'workspace'

      usePdfStore.setState({ activeTool: tool === '' ? 'dashboard' : tool })
      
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
    return () => window.removeEventListener('popstate', handlePopState)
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

  const ActiveComponent = ToolViews[activeTool]

  return (
    <main className="app">
      <Navigation />
      
      <div className="mainContent">
        <Suspense fallback={<div className="toolEmptyState"><div className="toolHero"><p>Loading component...</p></div></div>}>
          {ActiveComponent ? <ActiveComponent /> : (
            <div className="toolEmptyState">
              <div className="toolHero">
                <h2>Coming Soon</h2>
                <p>This tool is currently under construction in the next phase.</p>
              </div>
            </div>
          )}
        </Suspense>
      </div>
    </main>
  )
}
