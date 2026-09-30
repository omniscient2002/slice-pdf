import { useActiveTool } from '../../hooks/useRoute'
import { useEffect } from 'react'
import { Upload } from '../Upload'
import { usePdfStore } from '../../store'
import { mascot } from '../../mascot'
import { 
  Scissors, Files, ArrowLeftRight, FileType2, 
  ScanLine, Edit3, Shield, PenTool, 
  Stamp, Minimize2, Crop, Wrench, Settings, Package
} from 'lucide-react'

const ToolIcons: Record<string, React.ReactNode> = {
  split: <Scissors size={40} strokeWidth={1.5} />,
  merge: <Files size={40} strokeWidth={1.5} />,
  organize: <ArrowLeftRight size={40} strokeWidth={1.5} />,
  convert: <FileType2 size={40} strokeWidth={1.5} />,
  scan: <ScanLine size={40} strokeWidth={1.5} />,
  edit: <Edit3 size={40} strokeWidth={1.5} />,
  security: <Shield size={40} strokeWidth={1.5} />,
  forms: <PenTool size={40} strokeWidth={1.5} />,
  stamps: <Stamp size={40} strokeWidth={1.5} />,
  compress: <Minimize2 size={40} strokeWidth={1.5} />,
  crop: <Crop size={40} strokeWidth={1.5} />,
  repair: <Wrench size={40} strokeWidth={1.5} />,
  meta: <Settings size={40} strokeWidth={1.5} />,
  batchScan: <Package size={40} strokeWidth={1.5} />
}

interface EmptyStateProps {
  title: string
  description: string
  compact?: boolean
  /** Optional notice rendered under the upload control (e.g. safety warnings). */
  children?: React.ReactNode
}

export function EmptyState({ title, description, compact, children }: EmptyStateProps) {
  const activeTool = useActiveTool()
  const icon = ToolIcons[activeTool]

  useEffect(() => {
    mascot.emit({ event: 'EMPTY_STATE', context: { tool: activeTool } })
  }, [activeTool])

  return (
    <div className="toolEmptyState">
      <div className="toolHero">
        {icon && (
          <div className={`empty-state-icon tool-tile ${activeTool}`}>
            <div className="tool-tile-icon">
              {icon}
            </div>
          </div>
        )}
        <h2>{title}</h2>
        <p>{description}</p>
        <Upload compact={compact} />
        {children}
      </div>
    </div>
  )
}
