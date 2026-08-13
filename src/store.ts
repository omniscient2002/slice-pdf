import { create } from 'zustand'
import type { PdfFile, SplitResult, ToolId } from './types'

export interface StagedDoc {
  id: string
  imageUrls: string[]
  pdfBytes?: Uint8Array
  finalName: string
  finalSize?: number
  targetKb: number
}

interface PdfState {
  files: PdfFile[]
  activeId: string | null
  activeTool: ToolId
  points: Record<string, number[]>
  results: SplitResult[]
  theme: 'dark' | 'light'
  
  add: (files: PdfFile[]) => void
  remove: (id: string) => void
  active: (id: string) => void
  setTool: (tool: ToolId) => void
  reorderFiles: (oldIndex: number, newIndex: number) => void
  
  togglePoint: (fileId: string, page: number) => void
  clearPoints: (fileId: string) => void
  
  setStatus: (id: string, status: PdfFile['status']) => void
  setResults: (results: SplitResult[]) => void
  updateFile: (id: string, newFile: PdfFile) => void
  toggleTheme: () => void
  reset: () => void
  
  batchScan: {
    stage: 'CAPTURE' | 'COMPRESSING' | 'RENAME_REVIEW' | 'SUCCESS'
    currentPages: string[]
    stagedDocs: StagedDoc[]
    compressProgress: number
  }
  setBatchScanState: (patch: Partial<PdfState['batchScan']>) => void
  resetBatchScan: () => void
}

const getInitialTheme = (): 'dark' | 'light' => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('theme')
    if (saved === 'dark' || saved === 'light') {
      if (saved === 'light') document.documentElement.classList.add('light-theme')
      return saved
    }
  }
  return 'dark'
}

export const usePdfStore = create<PdfState>((set) => ({
  theme: getInitialTheme(),
  files: [],
  activeId: null,
  activeTool: 'dashboard',
  points: {},
  results: [],
  batchScan: {
    stage: 'CAPTURE',
    currentPages: [],
    stagedDocs: [],
    compressProgress: 0
  },
  
  add: (newFiles) => set((s) => { 
    return { 
      files: [...s.files, ...newFiles], 
      activeId: s.activeId ?? newFiles[0]?.id ?? null 
    }
  }),
  
  remove: (id) => set((s) => { 
    const files = s.files.filter((file) => file.id !== id)
    const { [id]: _, ...points } = s.points
    return { 
      files, 
      points, 
      activeId: s.activeId === id ? files[0]?.id ?? null : s.activeId 
    } 
  }),
  
  active: (activeId) => set({ activeId }),
  
  reorderFiles: (oldIndex, newIndex) => set((s) => {
    const newFiles = [...s.files]
    const [moved] = newFiles.splice(oldIndex, 1)
    newFiles.splice(newIndex, 0, moved)
    return { files: newFiles }
  }),
  
  setTool: (activeTool) => {
    set({ activeTool, files: [], activeId: null, points: {}, results: [] })
  },
  
  togglePoint: (fileId, page) => set((s) => { 
    const old = s.points[fileId] ?? []
    return { 
      points: { 
        ...s.points, 
        [fileId]: old.includes(page) 
          ? old.filter((p) => p !== page) 
          : [...old, page].sort((a, b) => a - b) 
      } 
    } 
  }),
  
  clearPoints: (fileId) => set((s) => ({ points: { ...s.points, [fileId]: [] } })),
  
  setStatus: (id, status) => set((s) => ({ files: s.files.map((f) => f.id === id ? { ...f, status } : f) })),
  setResults: (results) => set({ results }),
  
  updateFile: (id, newFile) => set((s) => ({
    files: s.files.map(f => f.id === id ? newFile : f)
  })),

  toggleTheme: () => set((s) => {
    const newTheme = s.theme === 'dark' ? 'light' : 'dark'
    if (newTheme === 'light') {
      document.documentElement.classList.add('light-theme')
    } else {
      document.documentElement.classList.remove('light-theme')
    }
    localStorage.setItem('theme', newTheme)
    return { theme: newTheme }
  }),

  reset: () => set((s) => {
    return { files: [], activeId: null, points: {}, results: [] }
  }),
  
  setBatchScanState: (patch) => set((s) => ({
    batchScan: { ...s.batchScan, ...patch }
  })),
  
  resetBatchScan: () => set({
    batchScan: { stage: 'CAPTURE', currentPages: [], stagedDocs: [], compressProgress: 0 }
  })
}))
