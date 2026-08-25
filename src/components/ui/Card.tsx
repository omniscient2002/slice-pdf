import type { HTMLAttributes } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'sm' | 'md' | 'lg'
}

export function Card({ padding = 'md', className = '', children, ...props }: CardProps) {
  return (
    <div className={`ui-card ui-card--${padding} ${className}`} {...props}>
      {children}
    </div>
  )
}
