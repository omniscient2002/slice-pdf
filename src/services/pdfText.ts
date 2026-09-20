// pdf-lib's built-in Helvetica uses WinAnsi (CP-1252). Characters outside that
// range make drawText/widthOfTextAtSize throw and abort the whole operation, so
// text destined for a standard font is sanitised first. Unsupported characters
// become spaces rather than crashing.
const WINANSI_UNDEFINED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d])

export function toWinAnsiSafe(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    const printable = code >= 0x20 && code <= 0xff
    const safe = printable
      ? (code <= 0x7e || (code >= 0xa0 && !WINANSI_UNDEFINED.has(code)))
      : false
    out += safe ? text[i] : ' '
  }
  return out
}

export interface WidthMeasurer {
  widthOfTextAtSize(text: string, size: number): number
}

/**
 * Greedy word wrap with a hard-break fallback for words longer than a line.
 * Linear in the number of words (no repeated whole-string measurement).
 */
export function wrapText(font: WidthMeasurer, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  const words = text.split(/\s+/).filter((w) => w.length > 0)
  let line = ''

  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      line = test
      continue
    }
    if (line) {
      lines.push(line)
      line = ''
    }
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      line = word
      continue
    }
    // The word alone is wider than a line: break it character by character.
    let chunk = ''
    for (const ch of word) {
      if (chunk && font.widthOfTextAtSize(chunk + ch, size) > maxWidth) {
        lines.push(chunk)
        chunk = ch
      } else {
        chunk += ch
      }
    }
    line = chunk
  }

  if (line) lines.push(line)
  return lines.length ? lines : ['']
}
