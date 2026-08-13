export type FileStatus = 'ready' | 'processing' | 'done' | 'error'

export type ToolId = 
  | 'dashboard'
  | 'help'
  | 'split' | 'merge' | 'organize'
  | 'convert' | 'scan' | 'edit'
  | 'security' | 'forms' | 'stamps'
  | 'compress' | 'crop' | 'repair' | 'meta'
  | 'batchScan'

export interface PdfFile {
  id: string
  file: File
  name: string
  pages: number
  size: number
  status: FileStatus
}

export interface SplitResult {
  id: string
  fileId: string
  name: string
  start: number
  end: number
  bytes: Uint8Array
}

export interface ProcessedOutput {
  id: string
  name: string
  bytes: Uint8Array
  type?: string
}

export interface PageItem {
  id: string
  fileId: string
  pageIndex: number
}

export interface ScannedPage {
  id: string
  imageData: string
  filter: 'none' | 'bw' | 'grayscale' | 'contrast'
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
}

export interface FormField {
  id: string
  type: 'text' | 'checkbox' | 'radio' | 'dropdown'
  name: string
  value: string | boolean
}

export interface WatermarkOptions {
  text: string
  opacity: number
  rotation: number
  color: string
}

export interface PageNumberOptions {
  position: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'
  format: string
}

export interface HeaderFooterOptions {
  headerText: string
  footerText: string
}

export interface BatesOptions {
  prefix: string
  suffix: string
  startNumber: number
  zeroPadding: number
}

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

export interface CompareResult {
  additions: number
  deletions: number
  diffImageURL: string
}

export interface PdfMetadata {
  title: string
  author: string
  subject: string
  keywords: string
  creator: string
  producer: string
}
