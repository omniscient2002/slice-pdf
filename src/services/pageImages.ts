/**
 * Page images are held as object URLs rather than base64 data URLs.
 *
 * Base64 costs 4 bytes for every 3 it carries, and a capture is full camera
 * resolution, so a hundred-page scan was holding several hundred megabytes of
 * JavaScript strings at once — on a phone, where the heap is smaller than the
 * page, that is a tab that disappears with no error. An object URL is a handle
 * to bytes the browser is already managing, and hands the pressure off the JS
 * heap entirely.
 *
 * Two rules keep this safe, and both are easy to get wrong:
 *
 *   - Never revoke a URL that anything still points at. Pages move from
 *     `currentPages` into a staged document, so the URL outlives the list it
 *     came from; revoking on capture-clear alone would break the review screen.
 *   - Never assume an input is a data URL. `loadImage` accepts either, but code
 *     that measures or decodes a URL by parsing base64 out of it silently
 *     reports zero for a blob.
 */

const BLOB_URLS = 'blob:'

export function isObjectUrl(url: string): boolean {
  return url.startsWith(BLOB_URLS)
}

/**
 * Re-homes an image behind an object URL, returning the same string shape the
 * rest of the scanner already passes around.
 *
 * Already an object URL: passed through, so converting twice is harmless.
 */
export async function toObjectUrl(source: string): Promise<string> {
  if (isObjectUrl(source)) return source

  const response = await fetch(source)
  return URL.createObjectURL(await response.blob())
}

/** Converts a canvas straight to an object URL, skipping the base64 round trip. */
export function canvasToObjectUrl(canvas: HTMLCanvasElement, quality: number, type = 'image/jpeg'): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode the captured page.'))
          return
        }
        resolve(URL.createObjectURL(blob))
      },
      type,
      quality
    )
  })
}

/**
 * Decoded byte length of an image URL, whatever kind it is.
 *
 * A blob URL carries its size directly. A data URL has to be estimated from the
 * base64 length, which is what the old code did for every page — and which
 * returns zero for a blob, quietly reporting a staged document as empty.
 */
export async function imageUrlBytes(url: string): Promise<number> {
  if (isObjectUrl(url)) {
    const response = await fetch(url)
    return (await response.blob()).size
  }
  const comma = url.indexOf(',')
  if (comma < 0) return 0
  return Math.floor((url.length - comma - 1) * 0.75)
}

/** Synchronous best-effort size, for the places that cannot await. */
export function imageUrlBytesSync(url: string, knownBlobSizes?: Map<string, number>): number {
  if (isObjectUrl(url)) return knownBlobSizes?.get(url) ?? 0
  const comma = url.indexOf(',')
  if (comma < 0) return 0
  return Math.floor((url.length - comma - 1) * 0.75)
}

/**
 * Releases the object URLs a set of pages owns.
 *
 * Only call this for pages that are being discarded — cleared, or finished with
 * after the PDF has been written. Data URLs are left alone: there is nothing to
 * release, and revoking a non-blob URL would throw.
 */
export function revokeImageUrls(urls: readonly string[]): void {
  for (const url of urls) {
    if (isObjectUrl(url)) URL.revokeObjectURL(url)
  }
}
