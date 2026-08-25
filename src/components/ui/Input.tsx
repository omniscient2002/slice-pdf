import { useState, forwardRef, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  revealToggle?: boolean
  error?: string
  fullWidth?: boolean
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, revealToggle, error, fullWidth, className = '', type = 'text', ...props },
  ref
) {
  const [show, setShow] = useState(false)
  const inputType = revealToggle ? (show ? 'text' : 'password') : type

  return (
    <div className={`ui-input-wrapper ${fullWidth ? 'ui-input-wrapper--full' : ''} ${className}`}>
      {label && <label className="ui-input-label">{label}</label>}
      <div className="ui-input-row">
        <input ref={ref} type={inputType} className="ui-input" {...props} />
        {revealToggle && (
          <button
            type="button"
            className="ui-input-reveal"
            onClick={() => setShow(s => !s)}
            tabIndex={-1}
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {error && <span className="ui-input-error">{error}</span>}
    </div>
  )
})
