import { HelpCircle, Scissors, ShieldCheck, ArrowLeft } from 'lucide-react'
import { usePdfStore } from '../store'

export function Navigation() {
  const { activeTool, setTool } = usePdfStore()

  return (
    <header>
      <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        <div className="brand" onClick={() => setTool('dashboard')} style={{ cursor: 'pointer' }}>
          <span><Scissors /></span>Slice<span className="dot">.</span>
        </div>
        
        {activeTool !== 'dashboard' && (
          <button 
            onClick={() => setTool('dashboard')} 
            className="secondary" 
            style={{ padding: '6px 12px', fontSize: 13, background: 'rgba(255,255,255,0.05)', border: 'none' }}
          >
            <ArrowLeft size={14} style={{ marginRight: 6 }} /> Back to Tools
          </button>
        )}
      </div>
      
      <div className="headerActions">
        <span className="privacy">
          <ShieldCheck size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4, color: '#22c55e' }} />
          Your files never leave this device
        </span>
        <button className="iconButton" aria-label="Help" onClick={() => setTool('help')}><HelpCircle /></button>
      </div>
    </header>
  )
}
