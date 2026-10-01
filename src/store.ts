import { create } from 'zustand'
import { get as getIDB, set as setIDB } from 'idb-keyval'

/**
 * Recents are a convenience, not a requirement.
 *
 * IndexedDB is missing in a few real places — private windows on some browsers,
 * a prerender pass, the test environment — and `idb-keyval` throws on access
 * rather than returning a rejected promise. A user who cannot keep a recents
 * list should still be able to add a file, so every call is guarded and a
 * failure just means the list is not persisted.
 */
const hasIdb = (() => {
  try {
    return typeof indexedDB !== 'undefined'
  } catch {
    return false
  }
})()

const saveRecents = (entries: RecentFile[]) => {
  if (!hasIdb) return
  try {
    void setIDB('recentFiles', entries).catch((e) => {
      console.error('Failed to save recent files', e)
    })
  } catch (e) {
    console.error('Failed to save recent files', e)
  }
}

const loadRecents = async (): Promise<RecentFile[]> => {
  if (!hasIdb) return []
  try {
    return (await getIDB<RecentFile[]>('recentFiles')) ?? []
  } catch {
    return []
  }
}
import type { PdfFile, ProcessedOutput, ToolId, CropOptions } from './types'
import { navigateToTool } from './router'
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
  flowResume: { remaining: StageConfig[]; label: string; atStage?: number } | null
  setFlowResume: (resume: { remaining: StageConfig[]; label: string; atStage?: number } | null) => void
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

const applyThemeClass = (theme: 'dark' | 'light') => {
  // Optional throughout: this runs at module load, so anything that imports the
  // store without a full DOM (the test environment, a prerender pass) would
  // otherwise fail on import rather than on the thing it was doing.
  const root = typeof document !== 'undefined' ? document.documentElement : undefined
  root?.classList?.toggle('light-theme', theme === 'light')
}

const getInitialTheme = (): 'dark' | 'light' => {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('theme') : null
  const theme = saved === 'dark' || saved === 'light' ? saved : 'light'
  applyThemeClass(theme)
  return theme
}

// Tracks whether the async IndexedDB load has finished, so a file added during
// startup cannot overwrite previously persisted recents with a partial list.
let recentsLoaded = false

export const usePdfStore = create<PdfState>((set, get) => ({
  theme: getInitialTheme(),
  files: [],
  activeId: null,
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
      saveRecents(limited)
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
    const last = s.files.length - 1
    // Out-of-range indices used to fall through to splice, which clamps to the
    // end of the list. Dropping a file past the last position therefore silently
    // moved it to the bottom instead of doing nothing, so a stale index from a
    // drag that outlived the list reordered files nobody asked to reorder.
    if (oldIndex < 0 || oldIndex > last || newIndex < 0 || newIndex > last) return s
    if (oldIndex === newIndex) return s
    const newFiles = [...s.files]
    const [moved] = newFiles.splice(oldIndex, 1)
    newFiles.splice(newIndex > oldIndex ? newIndex - 1 : newIndex, 0, moved)
    return { files: newFiles }
  }),
  
  /** Switches to a different tool without clearing the current workspace state (files, points, results) */
  navigateTool: (tool) => navigateToTool(tool),

  /** Switches to a different tool and completely resets the workspace state */
  setTool: (tool) => {
    set({ files: [], activeId: null, points: {}, results: [], cropOptions: {} })
    navigateToTool(tool)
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
      continueToken: get().continueToken + 1
    })
    navigateToTool(tool)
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
      const stored = await loadRecents()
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
        saveRecents(limited)
      }
    } catch (e) {
      console.error('Failed to load recent files', e)
    } finally {
      recentsLoaded = true
    }
  },

  clearRecentFiles: async () => {
    try {
      if (hasIdb) {
        try {
          await setIDB('recentFiles', [])
        } catch (e) {
          console.error('Failed to clear recent files', e)
        }
      }
      set({ recentFiles: [] })
    } catch (e) {
      console.error('Failed to clear recent files', e)
    }
  }
}))

// Load recents on init
usePdfStore.getState().loadRecentFiles()
