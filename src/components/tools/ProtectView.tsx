import { useState, useEffect, useRef } from 'react'
import { Download, Lock, Unlock, LoaderCircle, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { MIN_PASSWORD_LENGTH, protectPdf, unlockPdf } from '../../services/pdfSecurity'
import { download } from '../../services/fileHelpers'
import type { ProcessedOutput } from '../../types'
import { usePdfStore } from '../../store'
import { EmptyState } from '../common/EmptyState'
import { SuccessScreen } from '../common/SuccessScreen'
import { SegmentedControl } from '../common/SegmentedControl'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'

function isPasswordError(e: unknown): boolean {
  if (!(e instanceof Error)) return false
  const msg = e.message.toLowerCase()
  return e.name === 'EncryptedPDFError' || msg.includes('password') || msg.includes('incorrect') || msg.includes('invalid')
}

export function ProtectView() {
  const files = usePdfStore(s => s.files)
  const activeId = usePdfStore(s => s.activeId)
  const reset = usePdfStore(s => s.reset)
  const continueToken = usePdfStore(s => s.continueToken)
  const setTool = usePdfStore(s => s.setTool)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<ProcessedOutput | null>(null)
  // A carried-in result replaces whatever this view was showing: the
  // success screen describes the file that was just produced, not the one
  // now in the workspace. Matters most when carrying into this same tool,
  // where the router sees no path change and nothing else would reset.
  useEffect(() => { setResult(null) }, [continueToken])

  const current = files.find((file) => file.id === activeId)

  const [mode, setMode] = useState<'protect' | 'unlock'>('protect')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setPassword('')
    setConfirmPassword('')
    passwordRef.current?.focus()
  }, [mode])

  // An encrypted file in this tool is an unlock job by definition — nothing else
  // can act on it. Carrying one in from "Unlock it" on a success screen arrived
  // here still sitting on Protect, offering to password a file that already has
  // one, which the button then refuses.
  useEffect(() => {
    if (current?.encrypted) setMode('unlock')
  }, [current?.encrypted])

  async function processSecurity() {
    if (!current) return
    if (!password) return toast.error('Please enter a password.')
    if (mode === 'protect') {
      if (password.length < MIN_PASSWORD_LENGTH) {
        return toast.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
      }
      if (password !== confirmPassword) return toast.error('Passwords do not match.')
    }
    setWorking(true)
    try {
      let output
      if (mode === 'protect') {
        output = await protectPdf(current, password)
      } else {
        output = await unlockPdf(current, password)
      }
      setResult(output)
      toast.success(mode === 'protect' ? 'PDF encrypted successfully.' : 'PDF unlocked successfully.')
    } catch (e: any) {
      console.error(e)
      if (mode === 'unlock' && isPasswordError(e)) {
        toast.error('Incorrect password. Please try again.')
      } else {
        toast.error(e.message || 'Operation failed. Check the password if unlocking.')
      }
      setPassword('')
      passwordRef.current?.focus()
    } finally {
      setWorking(false)
    }
  }

  if (result) {
    return (
      <SuccessScreen
        outputs={result ? [result] : []}
        encrypted={mode === 'protect'}
        title={mode === 'protect' ? 'PDF Encrypted' : 'PDF Unlocked'}
        description="Your PDF security settings have been updated successfully."
        actions={
          <>
            <Button variant="secondary" onClick={() => { setResult(null); setPassword(''); reset() }}>Process Another</Button>
            <Button variant="secondary" onClick={() => { setTool('dashboard') }}>Back to Home</Button>
            <Button variant="primary" onClick={() => download(result.name, result.bytes, result.type)}>
              <Download size={18} /> Download
            </Button>
          </>
        }
      />
    )
  }

  if (!current) {
    return (
      <EmptyState 
        title="Protect or Unlock PDF"
        description="Add password encryption or remove it from your PDF."
      />
    )
  }

  return (
    <div className="toolWorkspace">
      <div className="workspace workspace-center">
        
        <div className="card protect-card">
          
          <div className="protect-segmented-control-container">
            <SegmentedControl 
              options={[
                { id: 'protect', label: 'Protect', icon: <Lock size={14} /> },
                { id: 'unlock', label: 'Unlock', icon: <Unlock size={14} /> }
              ]}
              value={mode}
              onChange={setMode as any}
            />
          </div>

          <h3 className="protect-title">{mode === 'protect' ? 'Set a password' : 'Enter the password'}</h3>
          <p className="protect-description">
            {mode === 'protect'
              ? 'This password will be required to open the PDF.'
              : 'Provide the correct password to remove encryption.'}
          </p>

          {current?.encrypted && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 'var(--space-4)', color: 'var(--text-secondary)', fontSize: 'var(--font-sm)' }}>
              <ShieldAlert size={16} />
              This file is password-protected.
            </div>
          )}

          <Input
            ref={passwordRef}
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            minLength={mode === 'protect' ? MIN_PASSWORD_LENGTH : undefined}
            aria-label="Password"
            onKeyDown={e => e.key === 'Enter' && processSecurity()}
            revealToggle
            fullWidth
          />

          {mode === 'protect' && (
            <Input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              aria-label="Confirm password"
              onKeyDown={e => e.key === 'Enter' && processSecurity()}
              revealToggle
              fullWidth
            />
          )}

          {mode === 'protect' && current?.encrypted && (
            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--font-sm)', margin: '0 0 var(--space-3)' }}>
              This file is already encrypted. Switch to Unlock to remove its password first.
            </p>
          )}

          <Button
            variant="primary"
            fullWidth
            onClick={processSecurity}
            disabled={working || !password || (mode === 'protect' && !!current?.encrypted)}
          >
            {working ? <LoaderCircle className="spin" /> : (mode === 'protect' ? <Lock size={18} /> : <Unlock size={18} />)}
            {working ? 'Processing…' : (mode === 'protect' ? 'Encrypt PDF' : 'Unlock PDF')}
          </Button>
        </div>

      </div>
    </div>
  )
}
