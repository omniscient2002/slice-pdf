import { create } from 'zustand'
import { get as getIDB, set as setIDB } from 'idb-keyval'
import type { PdfFile, ProcessedOutput, ToolId, CropOptions } from './types'
import { routeByPath, pathForTool, routes } from './seo/routes'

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
  type?: string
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
  activePath: string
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
  setRoute: (path: string) => void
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

/**
 * Resolve the initial route from a real path (e.g. /merge-pdf). Legacy hash URLs
 * (#/merge) are migrated to their clean path so old links keep working and only
 * one canonical URL form is ever used.
 */
const resolveInitialRoute = (): { tool: ToolId; path: string } => {
  if (typeof window !== 'undefined') {
    const hashTool = window.location.hash.replace(/^#\/?/, '').split('/')[0]
    if (hashTool) {
      const legacy = routes.find((r) => r.tool === hashTool)
      if (legacy) {
        window.history.replaceState(null, '', legacy.path)
        return { tool: legacy.tool, path: legacy.path }
      }
    }
    const route = routeByPath(window.location.pathname)
    return { tool: route.tool, path: route.path }
  }
  return { tool: 'dashboard', path: '/' }
}

const initialRoute = resolveInitialRoute()

// Tracks whether the async IndexedDB load has finished, so a file added during
// startup cannot overwrite previously persisted recents with a partial list.
let recentsLoaded = false

export const usePdfStore = create<PdfState>((set, get) => ({
  theme: getInitialTheme(),
  files: [],
  activeId: null,
  activeTool: initialRoute.tool,
  activePath: initialRoute.path,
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
      // Only remember files whose bytes we can actually cache; a recent entry
      // without bytes is a dead end that always fails when clicked.
      if (size > MAX_RECENT_BYTES) return
      recents.unshift({
        id: f.id,
        name: f.name,
        size: f.size,
        date: Date.now(),
        type: f.file.type || undefined,
        bytes: f.bytes instanceof ArrayBuffer ? new Uint8Array(f.bytes) : f.bytes
      })
    })
    const limited = recents.slice(0, 5)
    // Before the initial IndexedDB load finishes, keep the list in memory only;
    // loadRecentFiles will merge and persist it so we never wipe stored recents.
    if (recentsLoaded) {
      setIDB('recentFiles', limited).catch(console.error)
    }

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
  navigateTool: (activeTool) => set({ activeTool, activePath: pathForTool(activeTool) }),

  /** Applies the tool and URL derived from a pathname (used for back/forward navigation) */
  setRoute: (path) => {
    const route = routeByPath(path)
    set({ activeTool: route.tool, activePath: route.path })
  },

  /** Switches to a different tool and completely resets the workspace state */
  setTool: (activeTool) => {
    set({ activeTool, activePath: pathForTool(activeTool), files: [], activeId: null, points: {}, results: [], cropOptions: {} })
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
      const stored = (await getIDB<RecentFile[]>('recentFiles')) ?? []
      const current = get().recentFiles
      if (current.length === 0) {
        set({ recentFiles: stored })
      } else {
        // The user added files while IndexedDB was still loading. Keep the new
        // ones first, append stored ones that are not already present, and persist.
        const merged = [...current]
        for (const r of stored) {
          if (!merged.some(m => m.name === r.name)) merged.push(r)
        }
        const limited = merged.slice(0, 5)
        set({ recentFiles: limited })
        setIDB('recentFiles', limited).catch(console.error)
      }
    } catch (e) {
      console.error('Failed to load recent files', e)
    } finally {
      recentsLoaded = true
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
