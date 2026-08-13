import { HelpCircle, Scissors, ShieldCheck, ArrowLeft, Sun, Moon } from 'lucide-react'
import { usePdfStore } from '../store'

export function Navigation() {
  const { activeTool, setTool, theme, toggleTheme } = usePdfStore()

  return (
    <header className="main-header">
      <div className="header-top">
        <div className="brand" onClick={() => setTool('dashboard')} style={{ cursor: 'pointer' }}>
          <span><Scissors strokeWidth={2.5} size={24} /></span>Slice.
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
          <button className="iconButton" aria-label="Help" onClick={() => setTool('help')}><HelpCircle size={20} strokeWidth={2.5} /></button>
        </div>
      </div>
      
      {activeTool !== 'dashboard' && (
        <div className="header-nav-row">
          <button 
            onClick={() => setTool('dashboard')} 
            className="backToToolsBtn"
          >
            <ArrowLeft size={16} strokeWidth={2.5} /> Back to Tools
          </button>
        </div>
      )}
    </header>
  )
}
