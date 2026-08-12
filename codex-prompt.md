# PROJECT: PDF Splitter — Modern Web Application
# TARGET: /home/cassandra/pdf-project
# PLATFORM: Arch Linux
# GOAL: Production-ready PDF splitter with Play Store deployment path (TWA/PWA)

## 1. PROJECT OVERVIEW

Build a single-page application (SPA) that allows users to upload multiple PDF files, visually define split points for each PDF via an interactive thumbnail viewer, and download the resulting split PDFs. The UI must feel like a native desktop-class application — inspired by Adobe Acrobat's precision and iLovePDF's simplicity, but with a unique, modern aesthetic.

## 2. TECH STACK (MANDATORY)

- **Frontend Framework:** React 18+ with TypeScript
- **Build Tool:** Vite (for fast HMR and optimized builds)
- **Styling:** Tailwind CSS + Framer Motion (for butter-smooth animations)
- **PDF Rendering:** PDF.js (Mozilla) via react-pdf or direct PDF.js integration
- **PDF Processing:** PDF-lib (client-side, zero server dependency)
- **State Management:** Zustand (lightweight, minimal boilerplate)
- **File Handling:** react-dropzone for drag-and-drop
- **Icons:** Lucide React (consistent, lightweight)
- **Notifications:** Sonner (toast notifications)
- **PWA:** vite-plugin-pwa for service worker, manifest, offline support
- **Play Store Path:** Bubblewrap CLI integration (Trusted Web Activity wrapper)

## 3. ARCHITECTURE & FILE STRUCTURE

```text
/home/cassandra/pdf-project/
├── public/
│   ├── manifest.json
│   └── icons/
├── src/
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppShell.tsx          # Main app container with sidebar
│   │   │   ├── Header.tsx            # Top bar with branding + actions
│   │   │   └── Sidebar.tsx           # File list / queue panel
│   │   ├── upload/
│   │   │   ├── DropZone.tsx          # Drag-and-drop area with animated states
│   │   │   ├── FileCard.tsx          # Individual file item in queue
│   │   │   └── UploadProgress.tsx    # Visual upload/processing indicator
│   │   ├── viewer/
│   │   │   ├── PDFViewer.tsx         # Main PDF canvas renderer
│   │   │   ├── ThumbnailStrip.tsx    # Vertical scrollable page thumbnails
│   │   │   ├── PageThumbnail.tsx     # Individual thumbnail with split markers
│   │   │   ├── SplitMarker.tsx       # Draggable/clickable split indicator
│   │   │   └── ZoomControls.tsx      # Zoom in/out/fit controls
│   │   ├── editor/
│   │   │   ├── SplitPointList.tsx    # List of defined split points per PDF
│   │   │   ├── SplitPointItem.tsx    # Individual split point with delete/edit
│   │   │   └── QuickActions.tsx      # "Split All", "Clear Points", "Auto-split"
│   │   ├── preview/
│   │   │   ├── SplitPreview.tsx      # Visual preview of resulting PDFs
│   │   │   └── ResultCard.tsx        # Download card for each split PDF
│   │   └── ui/                       # Reusable shadcn-style components
│   │       ├── Button.tsx
│   │       ├── Card.tsx
│   │       ├── Dialog.tsx
│   │       ├── Tooltip.tsx
│   │       ├── Badge.tsx
│   │       ├── Slider.tsx
│   │       └── Skeleton.tsx
│   ├── hooks/
│   │   ├── usePDFProcessor.ts        # PDF-lib integration logic
│   │   ├── useSplitPoints.ts         # Split point CRUD operations
│   │   ├── useFileQueue.ts           # Multi-file queue management
│   │   ├── usePDFThumbnail.ts        # Thumbnail generation from PDF.js
│   │   └── useKeyboardShortcuts.ts   # Keyboard navigation (arrows, delete, space)
│   ├── stores/
│   │   └── pdfStore.ts               # Zustand store for global state
│   ├── types/
│   │   └── index.ts                  # TypeScript interfaces
│   ├── utils/
│   │   ├── pdfHelpers.ts             # PDF manipulation utilities
│   │   ├── fileHelpers.ts            # File validation, size formatting
│   │   └── animationVariants.ts      # Reusable Framer Motion configs
│   ├── styles/
│   │   └── globals.css               # Tailwind directives + custom animations
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── vite.config.ts
├── tailwind.config.js
├── tsconfig.json
├── package.json
├── .nvmrc (node version)
└── bubblewrap-config/                # TWA configuration for Play Store
```

## 4. CORE FEATURES & FUNCTIONALITY

### 4.1 UPLOAD FLOW

- **Drag & Drop Zone:** Full-screen drop zone on initial load. Accept multiple PDFs.
  - Visual states: idle (subtle border pulse), drag-over (scale up, border highlight, background tint), processing (spinner + "Analyzing PDFs..." text), error (shake animation + red tint for invalid files).
  - Support click-to-browse fallback.
  - Show file count badge when files are dragged.
- **File Validation:** Reject non-PDFs with toast error. Warn if file > 50MB. Show file size in human-readable format.
- **Queue Panel:** Left sidebar showing all uploaded PDFs as a vertical list.
  - Each item: filename (truncated), page count badge, status indicator (pending/processing/ready/error).
  - Active file highlighted with accent color.
  - Reorderable via drag-and-drop (use @dnd-kit).
  - Remove individual files or "Clear All" with confirmation.

### 4.2 PDF VIEWER & SPLIT POINT DEFINITION

- **Main Viewer:** Center stage showing the currently selected PDF.
  - Render pages using PDF.js canvas at 1.5x-2x resolution for crisp thumbnails.
  - **Thumbnail Strip Mode:** Default view shows all pages as a vertical scrollable grid of thumbnails (like PowerPoint slide sorter).
    - Thumbnail size: 180px width, auto-height maintaining aspect ratio.
    - Gap between thumbnails: 16px.
    - Hover state: subtle scale (1.02) + shadow.
  - **Click-to-Split:** Clicking BETWEEN two thumbnails (in the gap) creates a split point.
    - Visual: A horizontal line with a "scissors" icon appears in the gap.
    - The line is draggable vertically to reposition between other pages.
    - Color: Accent color (indigo-500) with glow effect.
  - **Split Point List:** Right panel showing all split points for the active PDF.
    - Format: "Split after page X" with page thumbnail preview.
    - Each item has: page number, delete button, "preview split" button.
    - Clicking an item scrolls the thumbnail strip to that location.
  - **Auto-Split Options:**
    - "Split every N pages" — input field + apply button.
    - "Split by file size" — approximate MB per output file.
    - "Extract specific pages" — comma-separated page ranges (e.g., 1-5, 8, 10-12).

### 4.3 PREVIEW & VALIDATION

- **Live Preview:** Before processing, show a visual representation of how the PDF will be split.
  - Display resulting "chunks" as cards showing: chunk name, page range, estimated file size, page count.
  - Each chunk card is expandable to see thumbnail previews of included pages.
  - Highlight overlapping or invalid ranges in red.

### 4.4 PROCESSING & DOWNLOAD

- **Processing:** Client-side only using PDF-lib.
  - Show progress per file: "Splitting file 2 of 5... (Page 14/32)".
  - Use Web Workers for PDF processing to keep UI responsive (vite-plugin-comlink or raw Web Workers).
  - Parallel processing for multiple files (max 3 concurrent to prevent memory issues).
- **Download Options:**
  - Individual download per split result.
  - "Download All" as a ZIP file (using JSZip).
  - Save to Google Drive / Dropbox integration (optional but nice-to-have via OAuth2 if time permits).
- **Post-Download:** Option to start over or remove completed files from queue.

## 5. UI/UX SPECIFICATIONS (CRITICAL — FOLLOW EXACTLY)

### 5.1 DESIGN SYSTEM

- **Color Palette:**
  - Background: #0F0F11 (near-black, reduces eye strain)
  - Surface: #1A1A1E (cards, panels)
  - Surface Elevated: #222228 (hover states, active items)
  - Border: #2A2A30 (subtle dividers)
  - Primary Accent: #6366F1 (indigo-500)
  - Primary Hover: #818CF8 (indigo-400)
  - Success: #22C55E
  - Warning: #EAB308
  - Error: #EF4444
  - Text Primary: #F8FAFC
  - Text Secondary: #94A3B8
  - Text Muted: #64748B
- **Typography:** Inter font (Google Fonts). Weights: 400, 500, 600, 700.
  - Headings: 600 weight, tight tracking (-0.02em).
  - Body: 400 weight, 1.5 line height.
  - Mono: JetBrains Mono for page numbers, file sizes, code-like elements.
- **Border Radius:** Cards: 12px (rounded-xl); buttons and inputs: 8px (rounded-lg); thumbnails: 8px.
- **Shadows:**
  - Elevation 1: `0 1px 3px rgba(0,0,0,0.3)`
  - Elevation 2: `0 4px 12px rgba(0,0,0,0.4)`
  - Elevation 3: `0 8px 24px rgba(0,0,0,0.5)`
  - Glow (accent): `0 0 20px rgba(99,102,241,0.3)`

### 5.2 ANIMATIONS & MICRO-INTERACTIONS (BUTTER SMOOTH)

Use Framer Motion with these exact patterns:

- **Page Transitions:** AnimatePresence with fade + slight Y translation (`y: 20 → 0`, `opacity: 0 → 1`, duration `0.3s`, ease `[0.22, 1, 0.36, 1]`).
- **Stagger Children:** When list items appear, stagger by `0.05s` each.
- **Hover States:** Scale to `1.02`, background lightens, transition `0.2s ease-out`.
- **Split Marker Appearance:** Scale from `0 → 1` with spring physics (`stiffness: 300`, `damping: 20`) + opacity fade.
- **Drag & Drop:** Item being dragged: scale `1.05`, elevation 3, rotate `2deg`, opacity `0.9`; drop target: dashed highlighted border.
- **Processing States:** Button loading uses a shimmer; progress bars transition smoothly with an accent trailing glow.
- **Toast Notifications:** Slide in from top-right and auto-dismiss with a progress bar.

### 5.3 LAYOUT STRUCTURE

```text
┌─────────────────────────────────────────────────────────────┐
│  [Logo]  PDF Splitter                    [Settings] [Help]  │
├──────────┬──────────────────────────────────────┬───────────┤
│          │                                      │           │
│  UPLOAD  │         MAIN VIEWER                  │  SPLIT    │
│  QUEUE   │         (Thumbnail Strip)            │  POINTS   │
│  PANEL   │                                      │  PANEL    │
│          │    ┌─────┐  ┌─────┐  ┌─────┐        │           │
│  [File1] │    │ P1  │  │ P2  │  │ P3  │        │  [After   │
│  [File2] │    └─────┘  └──┬──┘  └─────┘        │   Page 3] │
│  [File3] │       [====SPLIT MARKER====]          │  [After   │
│          │    ┌─────┐  ┌─────┐  ┌─────┐        │   Page 7] │
│          │    │ P4  │  │ P5  │  │ P6  │        │           │
│          │    └─────┘  └─────┘  └─────┘        │           │
│          │                                      │           │
│          │  [Zoom: - 100% +]  [Fit Width]      │  [Auto-   │
│          │                                      │   Split]  │
├──────────┴──────────────────────────────────────┴───────────┤
│  [+ Add More PDFs]              [Split All] [Download ZIP]  │
└─────────────────────────────────────────────────────────────┘
```

### 5.4 RESPONSIVE BEHAVIOR

- **Desktop (1280px+):** Full 3-panel layout as shown above.
- **Tablet (768px-1279px):** Collapse split points into a bottom sheet/drawer. Queue becomes a collapsible sidebar.
- **Mobile (<768px):** Single column layout; queue as a bottom sheet; thumbnails in a two-column grid; split points as horizontal chips above thumbnails; primary actions through a floating action button.

## 6. KEYBOARD SHORTCUTS

- `Ctrl/Cmd + O`: Open file dialog
- `Ctrl/Cmd + Shift + O`: Add more files
- `Delete` or `Backspace`: Remove selected split point
- `Arrow Keys`: Navigate between thumbnails
- `S`: Toggle split point at current page boundary
- `Ctrl/Cmd + Enter`: Process all splits
- `Esc`: Close modals/drawers

## 7. STATE MANAGEMENT (ZUSTAND STORE)

```ts
interface PDFStore {
  files: PDFFile[];
  activeFileId: string | null;
  splitPoints: Record<string, SplitPoint[]>;
  processingStatus: Record<string, 'idle' | 'processing' | 'done' | 'error'>;
  results: Record<string, SplitResult[]>;

  addFiles: (files: File[]) => void;
  removeFile: (id: string) => void;
  setActiveFile: (id: string) => void;
  addSplitPoint: (fileId: string, afterPage: number) => void;
  removeSplitPoint: (fileId: string, pointId: string) => void;
  processSplits: () => Promise<void>;
  downloadResult: (fileId: string, resultId: string) => void;
  downloadAll: () => Promise<void>;
}
```

## 8. PERFORMANCE REQUIREMENTS

- **Lazy Loading:** Only render thumbnails for visible pages (react-window or virtual scrolling for large PDFs).
- **Memory Management:** Revoke object URLs after download; unload documents when removed; limit concurrent processing to 3.
- **Thumbnail Cache:** Cache generated thumbnails in IndexedDB (via idb-keyval).
- **Debouncing:** Debounce split point drag operations at 16ms (one frame).
- **Bundle Size:** Keep initial bundle below 200KB gzipped. Code-split the PDF.js worker and heavy components.

## 9. PWA & PLAY STORE PREPARATION

- **Manifest:** Include all required fields: name, short_name, start_url, `display: standalone`, theme_color, background_color, and 192×192 / 512×512 icons.
- **Service Worker:** Cache static assets and provide an offline fallback page.
- **TWA Setup:** Include `assetlinks.json` generation instructions, configure `bubblewrap init` with the PWA URL, and support Android 12+ splash screens.
- **Play Store Assets:** Generate feature graphic and screenshot placeholders in `/assets/playstore/`.

## 10. ERROR HANDLING & EDGE CASES

- Corrupted PDF: show an error toast with **Skip** and **Retry** actions.
- Password-protected PDF: detect it and show a password dialog.
- Single-page PDF: disable splitting and show an informative message.
- Memory limit approaching: warn the user and suggest processing fewer files.
- Browser without PDF support: graceful degradation with an upload-to-server fallback message, while retaining client-side processing as primary.

## 11. ACCESSIBILITY

- WCAG 2.1 AA compliance.
- All interactive elements are keyboard accessible.
- ARIA labels for split markers, e.g. `Split point after page 5, draggable`.
- Visible 2px-offset focus ring in the accent colour.
- Respect `prefers-reduced-motion` by disabling animations.

## 12. DEVELOPMENT WORKFLOW

1. Initialize with the Vite React TypeScript template.
2. Install all dependencies.
3. Set up Tailwind with custom design tokens.
4. Build the core store and types.
5. Implement upload flow and file queue.
6. Build the PDF viewer with thumbnail generation.
7. Implement split-point interaction logic.
8. Add the PDF-lib processing pipeline.
9. Polish animations and micro-interactions.
10. Add keyboard shortcuts.
11. Implement PWA configuration.
12. Add responsive breakpoints.
13. Test with 1-page, 1000-page, scanned, and encrypted PDFs.
14. Optimize performance and bundle size.
15. Prepare TWA and Play Store assets.

## 13. COMMANDS TO RUN

```bash
cd /home/cassandra/pdf-project
npm install
npm run dev
npm run build
npm run preview
npm run generate-pwa-assets
```

## 14. ADDITIONAL NOTES

- Do **not** use server-side processing. Everything must work offline.
- Use semantic HTML5 elements.
- Keep component files under 300 lines; extract subcomponents when needed.
- Add comprehensive JSDoc comments for complex functions.
- Include a development-only `/debug` route showing store state and performance metrics.
- Use CSS custom properties for theming so a dark/light toggle can be added later.

Generate the **complete project** with all files and fully functional, production-ready code. Do not leave stubs. It must work end-to-end: upload PDFs → define splits → process → download results.
