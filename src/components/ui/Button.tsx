import type { ButtonHTMLAttributes } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
  compact?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  compact = false,
  className = '',
  children,
  ...props
}: ButtonProps) {
  const baseClass = `ui-button ui-button--${variant} ui-button--${size}${fullWidth ? ' ui-button--full' : ''}${compact ? ' ui-button--compact' : ''} ${className}`
  return (
    <button className={baseClass} {...props}>
      {children}
    </button>
  )
}
