import { describe, it, expect, vi } from 'vitest'
import {
  canvasToObjectUrl, imageUrlBytes, imageUrlBytesSync, isObjectUrl, revokeImageUrls, toObjectUrl,
} from './pageImages'

/**
 * Page image storage.
 *
 * The scanner holds every captured page at once, so the encoding it chooses is
 * the difference between a long scan working and a tab dying without an error.
 * These cover the two properties that matter and that are easy to get wrong:
 *
 *   - a size is never reported as zero just because the URL is a blob, and
 *   - a URL is only ever released when the pages behind it are truly finished.
 */

describe('page image URLs', () => {
  it('recognises which URLs it owns', () => {
    expect(isObjectUrl('blob:http://localhost/abc')).toBe(true)
    expect(isObjectUrl('data:image/jpeg;base64,AAAA')).toBe(false)
    expect(isObjectUrl('https://example.com/a.jpg')).toBe(false)
  })

  describe('measuring', () => {
    it('reads a blob URL size from the blob itself', async () => {
      // This is the case that broke silently: the old estimate worked out the
      // size from the base64 length, which is zero for a blob, so every staged
      // scan reported a source size of nothing.
      const blob = new Blob([new Uint8Array(1234)], { type: 'image/jpeg' })
      const url = URL.createObjectURL(blob)
      try {
        expect(await imageUrlBytes(url)).toBe(1234)
      } finally {
        URL.revokeObjectURL(url)
      }
    })

    it('still estimates a data URL from its base64 length', async () => {
      // 12 base64 characters carry 9 bytes.
      const dataUrl = `data:image/jpeg;base64,${'A'.repeat(12)}`
      expect(await imageUrlBytes(dataUrl)).toBe(9)
      expect(imageUrlBytesSync(dataUrl)).toBe(9)
    })

    it('reports zero rather than throwing for a malformed URL', async () => {
      expect(await imageUrlBytes('not-a-url')).toBe(0)
      expect(imageUrlBytesSync('not-a-url')).toBe(0)
    })

    it('falls back to a caller-supplied size when measured synchronously', () => {
      const url = URL.createObjectURL(new Blob([new Uint8Array(10)]))
      try {
        expect(imageUrlBytesSync(url)).toBe(0)
        expect(imageUrlBytesSync(url, new Map([[url, 42]]))).toBe(42)
      } finally {
        URL.revokeObjectURL(url)
      }
    })
  })

  describe('converting', () => {
    it('re-homes a data URL behind a blob URL', async () => {
      const original = `data:image/jpeg;base64,${'A'.repeat(24)}`
      const url = await toObjectUrl(original)
      try {
        expect(isObjectUrl(url)).toBe(true)
        // The same bytes, just not base64 any more.
        expect(await imageUrlBytes(url)).toBe(Math.floor(24 * 0.75))
      } finally {
        revokeImageUrls([url])
      }
    })

    it('passes an existing blob URL through untouched', async () => {
      const url = URL.createObjectURL(new Blob([new Uint8Array(4)]))
      try {
        expect(await toObjectUrl(url)).toBe(url)
      } finally {
        revokeImageUrls([url])
      }
    })

    it('encodes a canvas without a base64 round trip', async () => {
      // jsdom-less environment: the canvas comes from the shared test stub.
      const { createCanvas } = await import('@napi-rs/canvas')
      const canvas = createCanvas(4, 4)
      const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
      ctx.fillStyle = '#f00'
      ctx.fillRect(0, 0, 4, 4)

      // Stand in for HTMLCanvasElement.toBlob, which the Node canvas lacks.
      ;(canvas as any).toBlob = (cb: (b: Blob | null) => void, type: string) => {
        const mime = (type === 'image/jpeg' ? 'image/jpeg' : 'image/png') as 'image/jpeg'
        // Node's Buffer is not assignable to BlobPart, so copy into a plain
        // ArrayBuffer the way the browser would hand it over.
        const bytes = canvas.toBuffer(mime)
        const copy = new Uint8Array(bytes.byteLength)
        copy.set(bytes)
        cb(new Blob([copy.buffer], { type: mime }))
      }

      const url = await canvasToObjectUrl(canvas as unknown as HTMLCanvasElement, 0.8)
      try {
        expect(isObjectUrl(url)).toBe(true)
        expect(await imageUrlBytes(url)).toBeGreaterThan(0)
      } finally {
        revokeImageUrls([url])
      }
    })
  })

  describe('releasing', () => {
    it('revokes blobs and leaves data URLs alone', () => {
      const spy = vi.spyOn(URL, 'revokeObjectURL')
      const blob = URL.createObjectURL(new Blob([new Uint8Array(1)]))

      revokeImageUrls([blob, 'data:image/jpeg;base64,AAAA', 'https://example.com/a.jpg'])

      // One call, for the blob. Revoking a data URL would throw, and an http URL
      // belongs to someone else.
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith(blob)
      spy.mockRestore()
    })
  })
})
