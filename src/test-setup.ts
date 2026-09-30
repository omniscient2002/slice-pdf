// Node test setup: polyfill a minimal `document` so DOM-touching code imported at
// module load time (sonner's CSS injection) and the canvas-based conversion
// functions (pdf_to_jpg, pdf_to_ppt) can run outside a browser.
//
// pdf.js detects Node via `process` (not `document`), so adding a `document`
// here does not change its internal rendering path (it still uses
// @napi-rs/canvas via its Node canvas factory).
import { createCanvas } from '@napi-rs/canvas'

function makeCanvas(): any {
  const canvas: any = createCanvas(1, 1)
  if (typeof canvas.toBlob !== 'function') {
    canvas.toBlob = (
      cb: (blob: Blob | null) => void,
      type = 'image/jpeg',
      _quality?: number
    ) => {
      try {
        const mime = type === 'image/jpeg' || type === 'image/jpg' ? 'image/jpeg' : 'image/png'
        cb(new Blob([canvas.toBuffer(mime)], { type: mime }))
      } catch {
        cb(null)
      }
    }
  }
  return canvas
}

function makeElement(): any {
  return {
    style: {},
    styleSheet: null,
    appendChild() {},
    removeChild() {},
    insertBefore() {},
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    getAttribute: () => null,
  }
}

if (typeof (globalThis as any).document === 'undefined') {
  ;(globalThis as any).document = {
    head: makeElement(),
    body: makeElement(),
    documentElement: {
      getAttribute: () => null,
      // The theme helper toggles a class on the root element at module load.
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains: () => false,
      },
    },
    hidden: false,
    createElement: (tag: string) => (tag === 'canvas' ? makeCanvas() : makeElement()),
    createTextNode: () => makeElement(),
    getElementsByTagName: () => [],
    addEventListener() {},
    removeEventListener() {},
  }
}
