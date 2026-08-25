import { create } from 'zustand'
import { get as getIDB, set as setIDB } from 'idb-keyval'
import type { PdfFile, ProcessedOutput, ToolId, CropOptions } from './types'

export interface StagedDoc {
  id: string
  imageUrls: string[]
  pdfBytes?: Uint8Array
  finalName: string
  finalSize?: number
  targetKb: number
}

export interface RecentFile {
  id: string
  name: string
  size: number
  date: number
  bytes?: Uint8Array
}

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel?: () => void
}

interface PdfState {
  files: PdfFile[]
  activeId: string | null
  activeTool: ToolId
  points: Record<string, number[]>
  results: ProcessedOutput[]
  theme: 'dark' | 'light'
  cropOptions: Record<string, Record<number, CropOptions>>

  recentFiles: RecentFile[]
  loadRecentFiles: () => Promise<void>
  clearRecentFiles: () => Promise<void>

  add: (files: PdfFile[]) => void
  remove: (id: string) => void
  active: (id: string) => void
  setTool: (tool: ToolId) => void
  navigateTool: (tool: ToolId) => void
  reorderFiles: (oldIndex: number, newIndex: number) => void

  togglePoint: (fileId: string, page: number) => void
  clearPoints: (fileId: string) => void

  setCropOptions: (fileId: string, page: number, options: CropOptions) => void

  setStatus: (id: string, status: PdfFile['status']) => void
  setResults: (results: ProcessedOutput[]) => void
  updateFile: (id: string, newFile: PdfFile) => void
  toggleTheme: () => void
  reset: () => void

  confirm: ConfirmOptions | null
  requestConfirm: (opts: ConfirmOptions) => void
  closeConfirm: () => void

  helpTool: string | null
  openHelp: (toolId: string) => void
  closeHelp: () => void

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
  // Light mode is the default.
  document.documentElement.classList.add('light-theme')
  return 'light'
}

const VALID_TOOLS: ToolId[] = [
  'dashboard', 'help', 'split', 'merge', 'organize',
  'convert', 'scan', 'edit', 'security', 'forms', 'stamps',
  'compress', 'crop', 'repair', 'meta', 'batchScan', 'founder'
]

/**
 * Restore the active tool from the URL hash so deep links and browser refreshes
 * land on the correct tool instead of always resetting to the dashboard.
 */
const getInitialTool = (): ToolId => {
  if (typeof window !== 'undefined') {
    const hash = window.location.hash.replace(/^#\/?/, '')
    const tool = hash.split('/')[0] as ToolId
    if (tool && VALID_TOOLS.includes(tool)) return tool
  }
  return 'dashboard'
}

// Tracks whether recents were modified before the async IndexedDB load resolves,
// so a slow initial load can't overwrite fresh recents with stale data.
let recentsModified = false

export const usePdfStore = create<PdfState>((set, get) => ({
  theme: getInitialTheme(),
  files: [],
  activeId: null,
  activeTool: getInitialTool(),
  points: {},
  results: [],
  cropOptions: {},
  recentFiles: [],
  confirm: null,
  requestConfirm: (opts) => set({ confirm: opts }),
  closeConfirm: () => set({ confirm: null }),
  helpTool: null,
  openHelp: (toolId) => set({ helpTool: toolId }),
  closeHelp: () => set({ helpTool: null }),
  batchScan: {
    stage: 'CAPTURE',
    currentPages: [],
    stagedDocs: [],
    compressProgress: 0
  },

  add: (newFiles) => {
    const s = get()
    const MAX_RECENT_BYTES = 25 * 1024 * 1024
    const recents = [...s.recentFiles]
    newFiles.forEach(f => {
      const idx = recents.findIndex(r => r.name === f.name)
      if (idx !== -1) recents.splice(idx, 1)
      const size = f.bytes instanceof ArrayBuffer ? f.bytes.byteLength : (f.bytes?.length ?? f.size)
      recents.unshift({ 
        id: f.id, 
        name: f.name, 
        size: f.size, 
        date: Date.now(), 
        bytes: size <= MAX_RECENT_BYTES
          ? (f.bytes instanceof ArrayBuffer ? new Uint8Array(f.bytes) : f.bytes)
          : undefined
      })
    })
    const limited = recents.slice(0, 5)
    recentsModified = true
    setIDB('recentFiles', limited).catch(console.error)
    
    set({ 
      files: [...s.files, ...newFiles], 
      activeId: s.activeId ?? newFiles[0]?.id ?? null,
      recentFiles: limited
    })
  },
  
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
    newFiles.splice(newIndex > oldIndex ? newIndex - 1 : newIndex, 0, moved)
    return { files: newFiles }
  }),
  
  /** Switches to a different tool without clearing the current workspace state (files, points, results) */
  navigateTool: (activeTool) => set({ activeTool }),
  
  /** Switches to a different tool and completely resets the workspace state */
  setTool: (activeTool) => {
    set({ activeTool, files: [], activeId: null, points: {}, results: [], cropOptions: {} })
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
  
  setCropOptions: (fileId, page, options) => set((s) => ({
    cropOptions: {
      ...s.cropOptions,
      [fileId]: { ...(s.cropOptions[fileId] ?? {}), [page]: options }
    }
  })),
  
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
    return { files: [], activeId: null, points: {}, results: [], cropOptions: {} }
  }),
  
  setBatchScanState: (patch) => set((s) => ({
    batchScan: { ...s.batchScan, ...patch }
  })),
  
  resetBatchScan: () => set({
    batchScan: { stage: 'CAPTURE', currentPages: [], stagedDocs: [], compressProgress: 0 }
  }),

  loadRecentFiles: async () => {
    try {
      const recents = await getIDB<RecentFile[]>('recentFiles')
      if (recents && !recentsModified) {
        set({ recentFiles: recents })
      }
    } catch (e) {
      console.error('Failed to load recent files', e)
    }
  },

  clearRecentFiles: async () => {
    try {
      await setIDB('recentFiles', [])
      set({ recentFiles: [] })
    } catch (e) {
      console.error('Failed to clear recent files', e)
    }
  }
}))

// Load recents on init
usePdfStore.getState().loadRecentFiles()
