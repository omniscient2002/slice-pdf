import { Check } from 'lucide-react'
import { ReactNode } from 'react'

interface SuccessScreenProps {
  title: string
  description: string
  actions: ReactNode
  children?: ReactNode
}

export function SuccessScreen({ title, description, actions, children }: SuccessScreenProps) {
  return (
    <div className="toolEmptyState">
      <div className="toolHero">
        <div className="success-icon-container">
          <Check size={32} className="success-tick" />
        </div>
        <h2>{title}</h2>
        <p>{description}</p>
        {children}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32, flexWrap: 'wrap' }}>
          {actions}
        </div>
      </div>
    </div>
  )
}
