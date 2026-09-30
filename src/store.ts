import { create } from 'zustand'
import { get as getIDB, set as setIDB } from 'idb-keyval'
import type { PdfFile, ProcessedOutput, ToolId, CropOptions } from './types'
import { routeByPath, pathForTool, routes } from './seo/routes'
import { outputToPdfFile } from './services/outputToFile'
import type { StageConfig } from './services/flowTypes'
import { planNames } from './services/naming'

export interface StagedDoc {
  id: string
  /**
   * The full set of captured source pages. This is the source of truth and is
   * NEVER truncated — re-running compression must rebuild the whole document.
   */
  imageUrls: string[]
  /** Single-page preview for the settings/review cards. Display only. */
  thumbUrl?: string
  pdfBytes?: Uint8Array
  finalName: string
  finalSize?: number
  /** Approximate bytes of the source images, so review can show a real saving. */
  sourceSize?: number
  targetKb: number
  /** Set when this document failed; the rest of the batch still completes. */
  error?: string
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
  /** Replaces the workspace with a result and switches tool — "continue to…". */
  continueWithResult: (output: ProcessedOutput, tool: ToolId) => Promise<void>
  /** Carry every result into the next tool — a split's parts, a batch's files. */
  continueWithResults: (outputs: ProcessedOutput[], tool: ToolId) => Promise<void>
  /**
   * Bumped whenever a result is carried into a tool.
   *
   * Seven tool views hold their finished output in local state rather than in
   * the store, so changing the workspace does not clear it. Carrying a result
   * into the tool you are *already on* therefore changed nothing visible — the
   * router saw the same path and the view stayed on its success screen. A file
   * carried in from "Unlock it" on the Protect screen did not unlock, and the
   * screen did not change. Views watch this to drop their stale result.
   */
  continueToken: number
  /**
   * The steps still to run, when a flow was interrupted by a capture.
   *
   * A scan step is a hand-off: the flow cannot take its own picture of paper,
   * so it stops and sends the user to the batch scanner. What it must not do
   * then forget is what the flow was going to do with the result — so the
   * remaining steps are parked here and the scanner offers to carry on.
   */
  flowResume: { remaining: StageConfig[]; label: string } | null
  setFlowResume: (resume: { remaining: StageConfig[]; label: string } | null) => void
  /**
   * The Scan step's settings, carried across to the batch scanner.
   *
   * Without this the step's target size and filter would be saved, shown on the
   * card, and then ignored — the scanner hardcodes 240KB and applies no filter.
   * A setting the app quietly does not honour is worse than one it refuses to
   * offer, so the two are handed over explicitly and read as defaults.
   */
  scanDefaults: { targetKb: number; filter: string; nameTemplate: string } | null
  setScanDefaults: (defaults: { targetKb: number; filter: string; nameTemplate: string } | null) => void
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
    /**
     * null => the COMPRESSING stage shows the settings screen.
     * 0-100 => a run is in progress.
     * Explicit, because overloading 0 as "not started" previously left the UI
     * stuck on a progress bar with no way to start after an error.
     */
    compressProgress: number | null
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
  continueToken: 0,
  flowResume: null,
  scanDefaults: null,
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
    compressProgress: null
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

    // Index into the Vault in the background so it stays a habit rather than
    // a page the user has to remember to visit. Never blocks or fails the add.
    void import('./services/vault')
      .then(({ addToVault }) => Promise.all(newFiles.map((f) => addToVault(f))))
      .catch(() => { /* the Vault is a convenience; never block opening a file */ })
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

  /**
   * Carries a produced result into another tool. Previously impossible: the
   * only way to change tools kept the ORIGINAL file, so a result could never
   * become the input to the next operation.
   */
  continueWithResult: async (output, tool) => {
    await get().continueWithResults([output], tool)
  },

  /**
   * Carries a whole set of results into the next tool.
   *
   * Splitting twelve files produces twelve results, and "compress the parts" is
   * the single most common thing anyone does next. Carrying only the first —
   * which is all this could do before — quietly compressed one file out of
   * twelve while the button said "Compress the parts".
   *
   * Names are made unique on the way in: several of these came out of a step
   * that names its output after the file it read, so a split of three same-named
   * files lands three identically-named results in the next tool's list.
   */
  continueWithResults: async (outputs, tool) => {
    if (outputs.length === 0) return
    const files: PdfFile[] = []
    for (const [index, output] of outputs.entries()) {
      const file = await outputToPdfFile(output)
      const name = planNames(outputs.map((o) => o.name))[index]
      files.push(name === file.name ? file : { ...file, name })
    }
    set({
      files,
      activeId: files[0].id,
      points: {},
      results: [],
      cropOptions: {},
      activeTool: tool,
      activePath: pathForTool(tool),
      continueToken: get().continueToken + 1
    })
  },
  
  setFlowResume: (resume) => set({ flowResume: resume }),

  setScanDefaults: (defaults) => set({ scanDefaults: defaults }),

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
    batchScan: { stage: 'CAPTURE', currentPages: [], stagedDocs: [], compressProgress: null }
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
