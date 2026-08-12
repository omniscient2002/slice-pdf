import { create } from 'zustand'
import type { PdfFile, SplitResult } from './types'

interface PdfState {
  files: PdfFile[]; activeId: string | null; points: Record<string, number[]>; results: SplitResult[]
  add: (files: PdfFile[]) => void; remove: (id: string) => void; active: (id: string) => void
  togglePoint: (fileId: string, page: number) => void; clearPoints: (fileId: string) => void
  setStatus: (id: string, status: PdfFile['status']) => void; setResults: (results: SplitResult[]) => void; reset: () => void
}
export const usePdfStore = create<PdfState>((set) => ({
  files: [], activeId: null, points: {}, results: [],
  add: (files) => set((s) => ({ files: [...s.files, ...files], activeId: s.activeId ?? files[0]?.id ?? null })),
  remove: (id) => set((s) => { const files = s.files.filter((file) => file.id !== id); const { [id]: _, ...points } = s.points; return { files, points, activeId: s.activeId === id ? files[0]?.id ?? null : s.activeId } }),
  active: (activeId) => set({ activeId }),
  togglePoint: (fileId, page) => set((s) => { const old = s.points[fileId] ?? []; return { points: { ...s.points, [fileId]: old.includes(page) ? old.filter((p) => p !== page) : [...old, page].sort((a, b) => a - b) } } }),
  clearPoints: (fileId) => set((s) => ({ points: { ...s.points, [fileId]: [] } })),
  setStatus: (id, status) => set((s) => ({ files: s.files.map((f) => f.id === id ? { ...f, status } : f) })),
  setResults: (results) => set({ results }), reset: () => set({ files: [], activeId: null, points: {}, results: [] }),
}))
