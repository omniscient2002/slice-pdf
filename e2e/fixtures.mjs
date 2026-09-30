// Tiny PNG fixtures for the batch-scanner tests. Written by hand rather than
// generated in-browser so the file input has real image bytes to read.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < w; x++) {
      raw[row + 1 + x * 3] = (rgb[0] + x * 3) % 256
      raw[row + 2 + x * 3] = (rgb[1] + y * 5) % 256
      raw[row + 3 + x * 3] = rgb[2]
    }
  }
  const chunks = []
  const crcTable = [...Array(256)].map((_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf) => {
    let c = 0xffffffff
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(body))
    return Buffer.concat([len, body, c])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  chunks.push(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  chunks.push(chunk('IHDR', ihdr))
  chunks.push(chunk('IDAT', deflateSync(raw)))
  chunks.push(chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat(chunks)
}

writeFileSync('e2e/page-1.png', png(300, 420, [220, 40, 40]))
writeFileSync('e2e/page-2.png', png(320, 440, [40, 90, 220]))
console.log('wrote e2e/page-1.png e2e/page-2.png')
