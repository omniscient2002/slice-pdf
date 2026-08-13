import { HelpCircle, Scissors, ShieldCheck, ArrowLeft, Sun, Moon } from 'lucide-react'
import { usePdfStore } from '../store'

export function Navigation() {
  const { activeTool, setTool, theme, toggleTheme } = usePdfStore()

  return (
    <header>
      <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
        <div className="brand" onClick={() => setTool('dashboard')} style={{ cursor: 'pointer' }}>
          <span><Scissors strokeWidth={2.5} size={24} /></span>Slice.
        </div>
        
        {activeTool !== 'dashboard' && (
          <button 
            onClick={() => setTool('dashboard')} 
            style={{ 
              display: 'flex', alignItems: 'center', gap: 8,
              fontFamily: '"Inter", sans-serif', fontSize: 14, fontWeight: 500,
              color: 'var(--text-secondary)'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text-primary)' }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-secondary)' }}
          >
            <ArrowLeft size={16} strokeWidth={2.5} /> Back to Tools
          </button>
        )}
      </div>
      
      <div className="headerActions">
        <span className="privacy">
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
    </header>
  )
}
