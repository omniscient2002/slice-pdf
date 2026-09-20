import { Check } from 'lucide-react'
import { ReactNode, useEffect } from 'react'
import { mascot } from '../../mascot'

interface SuccessScreenProps {
  title: string
  description: string
  actions: ReactNode
  children?: ReactNode
}

export function SuccessScreen({ title, description, actions, children }: SuccessScreenProps) {
  // One central success signal for every tool that reports completion.
  useEffect(() => {
    mascot.emit({ event: 'ACTION_SUCCESS', context: { title } })
  }, [title])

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
