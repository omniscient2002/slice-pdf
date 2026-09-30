export type FileStatus = 'ready' | 'processing' | 'done' | 'error'

export type ToolId = 
  | 'dashboard'
  | 'help'
  | 'split' | 'merge' | 'organize'
  | 'convert' | 'scan' | 'edit'
  | 'security' | 'forms' | 'stamps'
  | 'compress' | 'crop' | 'repair' | 'meta'
  | 'batchScan'
  | 'founder'
  | 'guide' | 'guides'
  | 'legal' | 'flows' | 'safety' | 'vault'

export interface PdfFile {
  id: string
  file: File
  name: string
  pages: number
  size: number
  status: FileStatus
  bytes?: Uint8Array | ArrayBuffer
  /** True if the file is password-protected and has not yet been unlocked. */
  encrypted?: boolean
}


export interface CropOptions {
  topPercent: number;    // 0.0 to 1.0
  bottomPercent: number; // 0.0 to 1.0
  leftPercent: number;   // 0.0 to 1.0
  rightPercent: number;  // 0.0 to 1.0
}

export interface ProcessedOutput {
  id: string
  name: string
  bytes: Uint8Array
  type?: string
  fileId?: string
  /** Set when a compression operation could not reduce the file size. */
  noImprovement?: boolean
  /** Original file size in bytes, provided by compression for reporting. */
  originalSize?: number
  /** Which compression strategy actually produced the output (for honest reporting). */
  strategy?: string
  /** Number of embedded images recompressed (image-based strategies). */
  imageCount?: number
  /**
   * Non-fatal problems the user should know about, e.g. a repair that silently
   * dropped pages. Surfaced in the UI so we never overstate what happened.
   */
  warnings?: string[]
}

export interface ScannedPage {
  id: string
  imageData: string
}

export interface OcrResult {
  text: string
  confidence: number
  boxes: { x: number; y: number; width: number; height: number; text: string }[]
}

export interface AnnotationItem {
  id: string
  pageIndex: number
  type: 'text' | 'image' | 'rect' | 'circle' | 'line' | 'draw' | 'highlight'
  x: number
  y: number
  width?: number
  height?: number
  content?: string
  color?: string
  opacity?: number
  /** Scale factor from CSS display pixels to PDF points for this annotation. */
  scale?: number
}

