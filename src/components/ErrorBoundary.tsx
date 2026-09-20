import { Component, ErrorInfo, ReactNode } from 'react'
import { AlertOctagon, RefreshCcw } from 'lucide-react'

interface Props {
  children?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
  errorInfo: ErrorInfo | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ errorInfo })
    console.error('Uncaught error:', error, errorInfo)
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 'var(--space-6)', minHeight: '100dvh', backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)', boxSizing: 'border-box' }}>
          <div className="card" style={{ maxWidth: 600, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 'var(--space-4)' }}>
            <div style={{ padding: 'var(--space-4)', backgroundColor: 'var(--bg-danger-subtle)', color: 'var(--danger)', borderRadius: '50%' }}>
              <AlertOctagon size={32} />
            </div>
            <div>
              <h2 style={{ marginBottom: 'var(--space-2)' }}>Something went wrong</h2>
              <p style={{ color: 'var(--text-secondary)' }}>An unexpected application error occurred. Please reload to continue. Your files have not been uploaded anywhere.</p>
            </div>

            {import.meta.env.DEV && (
              <div style={{ width: '100%', textAlign: 'left', backgroundColor: 'var(--bg-card)', padding: 'var(--space-3)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', overflow: 'auto', maxHeight: 200 }}>
                <p style={{ fontWeight: 600, color: 'var(--danger)', marginBottom: 'var(--space-2)', fontSize: '13px' }}>
                  {this.state.error && this.state.error.toString()}
                </p>
                <pre style={{ whiteSpace: 'pre-wrap', fontSize: '11px', color: 'var(--text-tertiary)', margin: 0, fontFamily: 'var(--font-mono)' }}>
                  {this.state.errorInfo?.componentStack}
                </pre>
              </div>
            )}

            <button className="primary" style={{ marginTop: 'var(--space-4)' }} onClick={() => window.location.reload()}>
              <RefreshCcw size={18} />
              Reload Application
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
