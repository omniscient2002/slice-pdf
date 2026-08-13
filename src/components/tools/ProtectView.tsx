import { useState } from 'react'
import { Download, Lock, Unlock, LoaderCircle, Check } from 'lucide-react'
import { toast } from 'sonner'
import { protectPdf, unlockPdf } from '../../services/pdfSecurity'
import { download } from '../../pdf'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'

export function ProtectView() {
  const { files, activeId, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
  const current = files.find((file) => file.id === activeId)
  
  const [mode, setMode] = useState<'protect' | 'unlock'>('protect')
  const [password, setPassword] = useState('')

  async function processSecurity() {
    if (!current) return
    if (!password) return toast.error('Please enter a password.')
    setWorking(true)
    try {
      let output
      if (mode === 'protect') {
        output = await protectPdf(current, password)
        toast.success('PDF successfully encrypted!')
      } else {
        output = await unlockPdf(current, password)
        toast.success('PDF successfully unlocked!')
      }
      setResult(output)
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || 'Operation failed. (Check password if unlocking)')
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div style={{ background: 'var(--success)', color: 'white', width: 64, height: 64, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <Check size={32} />
          </div>
          <h2>Document Ready!</h2>
          <p>Your PDF security settings have been updated.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32 }}>
            <button className="secondary" onClick={() => setResult(null)}>← Back to Editor</button>
            <button className="secondary" onClick={() => { reset(); setTool('dashboard') }}>Back to Home</button>
            <button className="secondary" onClick={() => { reset(); setResult(null); setPassword('') }}>Start Over</button>
            <button className="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} style={{ marginRight: 8 }} /> Download PDF
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!current) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <h2>Protect or Unlock PDF</h2>
          <p>Add password encryption to your PDF, or remove it if you know the password.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '40px' }}>
        
        <div style={{ background: 'var(--bg-surface)', padding: 40, borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,0.05)', maxWidth: 400, width: '100%', textAlign: 'center' }}>
          
          <div style={{ display: 'flex', background: 'var(--border-subtle)', borderRadius: 'var(--radius)', padding: 4, marginBottom: 30 }}>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius)', background: mode === 'protect' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'protect' ? '1px solid #6366f1' : '1px solid transparent', color: mode === 'protect' ? 'white' : 'var(--text-secondary)' }}
              onClick={() => setMode('protect')}
            >
              Protect
            </button>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius)', background: mode === 'unlock' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'unlock' ? '1px solid #6366f1' : '1px solid transparent', color: mode === 'unlock' ? 'white' : 'var(--text-secondary)' }}
              onClick={() => setMode('unlock')}
            >
              Unlock
            </button>
          </div>

          <h3 style={{ marginBottom: 12 }}>{mode === 'protect' ? 'Set a password' : 'Enter the password'}</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 24 }}>
            {mode === 'protect' 
              ? 'This password will be required to open and view the PDF.' 
              : 'You must provide the correct password to decrypt this file.'}
          </p>

          <input 
            type="password" 
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Password"
            style={{ width: '100%', padding: '12px 16px', borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.2)', color: 'white', marginBottom: 24 }}
          />

          <button className="primary" style={{ width: '100%', justifyContent: 'center' }} onClick={processSecurity} disabled={working}>
            {working ? <LoaderCircle className="spin" /> : (mode === 'protect' ? <Lock /> : <Unlock />)}
            {working ? 'Processing...' : (mode === 'protect' ? 'Encrypt PDF' : 'Unlock PDF')}
          </button>
        </div>

      </div>
    </div>
  )
}
