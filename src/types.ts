export type FileStatus = 'ready' | 'processing' | 'done' | 'error'
export interface PdfFile { id: string; file: File; name: string; pages: number; size: number; status: FileStatus }
export interface SplitResult { id: string; fileId: string; name: string; start: number; end: number; bytes: Uint8Array }
