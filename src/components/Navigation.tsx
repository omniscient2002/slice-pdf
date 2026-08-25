import { HelpCircle, ArrowLeft, Sun, Moon, Info } from 'lucide-react'
import { usePdfStore } from '../store'

export function Navigation() {
  const files = usePdfStore(s => s.files)
  const activeTool = usePdfStore(s => s.activeTool)
  const navigateTool = usePdfStore(s => s.navigateTool)
  const setTool = usePdfStore(s => s.setTool)
  const theme = usePdfStore(s => s.theme)
  const toggleTheme = usePdfStore(s => s.toggleTheme)
  const requestConfirm = usePdfStore(s => s.requestConfirm)
  const openHelp = usePdfStore(s => s.openHelp)

  function confirmThenGoHome(onConfirm: () => void) {
    if (files.length > 0) {
      requestConfirm({
        title: 'Unsaved work',
        message: 'Going back will clear all loaded files. Continue?',
        confirmLabel: 'Continue',
        onConfirm
      })
    } else {
      onConfirm()
    }
  }

  function handleBackToTools() {
    confirmThenGoHome(() => setTool('dashboard'))
  }

  return (
    <header className="main-header">
      <div className="header-top">
        <div
          className="brand"
          role="button"
          tabIndex={0}
          onClick={() => confirmThenGoHome(() => setTool('dashboard'))}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); confirmThenGoHome(() => setTool('dashboard')) } }}
          style={{ cursor: 'pointer' }}
        >
          <img className="brand-icon" src="/founder/app-icon.png" alt="Slice. PDF" />
          <span>Slice. PDF</span>
        </div>
        
        <div className="headerActions">
          <span className="privacy desktop-only">
            Local Canvas
          </span>
          <button 
            className="iconButton" 
            aria-label="Toggle Theme" 
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={20} strokeWidth={2.5} /> : <Moon size={20} strokeWidth={2.5} />}
          </button>
          <button
            className="iconButton"
            aria-label="About"
            onClick={() => navigateTool('founder')}
          >
            <Info size={20} strokeWidth={2.5} />
          </button>
          <button className="iconButton" aria-label="Help" onClick={() => {
            if (activeTool !== 'dashboard' && activeTool !== 'help' && activeTool !== 'founder') {
              openHelp(activeTool)
            } else {
              navigateTool('help')
            }
          }}><HelpCircle size={20} strokeWidth={2.5} /></button>
        </div>
      </div>
      
      {activeTool !== 'dashboard' && (
        <div className="header-nav-row">
          <button 
            onClick={handleBackToTools} 
            className="backToToolsBtn"
          >
            <ArrowLeft size={16} strokeWidth={2.5} /> Back to Tools
            {files.length > 0 && (
              <span style={{ 
                background: 'var(--color-accent)', 
                color: 'var(--color-accent-text)', 
                padding: '2px 8px', 
                borderRadius: 'var(--radius-full)', 
                fontSize: '11px', 
                fontWeight: 600,
                marginLeft: '8px'
              }}>
                {files.length} {files.length === 1 ? 'file' : 'files'}
              </span>
            )}
          </button>
        </div>
      )}
    </header>
  )
}
