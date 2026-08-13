import { useState } from 'react'
import { Download, Lock, Unlock, LoaderCircle, Check, Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { protectPdf, unlockPdf } from '../../services/pdfSecurity'
import { download } from '../../services/fileHelpers'
import { usePdfStore } from '../../store'
import { Upload } from '../Upload'

export function ProtectView() {
  const { files, activeId, reset, setTool } = usePdfStore()
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<any>(null)
  
  const current = files.find((file) => file.id === activeId)
  
  const [mode, setMode] = useState<'protect' | 'unlock'>('protect')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  async function processSecurity() {
    if (!current) return
    if (!password) return toast.error('Please enter a password.')
    setWorking(true)
    try {
      let output
      if (mode === 'protect') {
        output = await protectPdf(current, password)
      } else {
        output = await unlockPdf(current, password)
      }
      setResult(output)
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || 'Operation failed. Check the password if unlocking.')
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <div className="toolEmptyState">
        <div className="toolHero">
          <div className="success-icon-container">
            <Check size={28} className="success-tick" />
          </div>
          <h2>{mode === 'protect' ? 'PDF Encrypted' : 'PDF Unlocked'}</h2>
          <p>Your PDF security settings have been updated successfully.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
            <button className="secondary" onClick={() => { setResult(null); setPassword('') }}>Process Another</button>
            <button className="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</button>
            <button className="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} /> Download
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
          <p>Add password encryption or remove it from your PDF.</p>
          <Upload />
        </div>
      </div>
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-center">
        
        <div style={{ background: 'var(--bg-surface)', padding: 32, borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', maxWidth: 400, width: '100%', textAlign: 'center' }}>
          
          <div style={{ display: 'flex', background: 'var(--bg-base)', borderRadius: 'var(--radius-sm)', padding: 4, marginBottom: 24 }}>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius-sm)', background: mode === 'protect' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'protect' ? '1px solid var(--accent-primary)' : '1px solid transparent', color: mode === 'protect' ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: 500, fontSize: 14 }}
              onClick={() => setMode('protect')}
              aria-pressed={mode === 'protect'}
            >
              <Lock size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Protect
            </button>
            <button 
              style={{ flex: 1, padding: '10px 0', borderRadius: 'var(--radius-sm)', background: mode === 'unlock' ? 'var(--bg-elevated)' : 'transparent', border: mode === 'unlock' ? '1px solid var(--accent-primary)' : '1px solid transparent', color: mode === 'unlock' ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: 500, fontSize: 14 }}
              onClick={() => setMode('unlock')}
              aria-pressed={mode === 'unlock'}
            >
              <Unlock size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Unlock
            </button>
          </div>

          <h3 style={{ marginBottom: 8, fontSize: 18 }}>{mode === 'protect' ? 'Set a password' : 'Enter the password'}</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 20 }}>
            {mode === 'protect' 
              ? 'This password will be required to open the PDF.' 
              : 'Provide the correct password to remove encryption.'}
          </p>

          <div style={{ position: 'relative', marginBottom: 20 }}>
            <input 
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password"
              aria-label="Password"
              onKeyDown={e => e.key === 'Enter' && processSecurity()}
              style={{ width: '100%', padding: '12px 44px 12px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', fontSize: 16 }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', padding: 8, color: 'var(--text-muted)' }}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <button className="primary" style={{ width: '100%', justifyContent: 'center' }} onClick={processSecurity} disabled={working || !password}>
            {working ? <LoaderCircle className="spin" /> : (mode === 'protect' ? <Lock size={18} /> : <Unlock size={18} />)}
            {working ? 'Processing…' : (mode === 'protect' ? 'Encrypt PDF' : 'Unlock PDF')}
          </button>
        </div>

      </div>
    </div>
  )
}
