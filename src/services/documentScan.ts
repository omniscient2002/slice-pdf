export type ScanFilter = 'magic' | 'color' | 'grayscale' | 'bw'

export interface Point {
  x: number
  y: number
}

export interface Quad {
  tl: Point
  tr: Point
  br: Point
  bl: Point
}

const MAX_SIDE = 1800

function get2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  return canvas.getContext('2d', { willReadFrequently: true })!
}

export function videoFrameToCanvas(video: HTMLVideoElement): HTMLCanvasElement {
  const w = video.videoWidth || 640
  const h = video.videoHeight || 480
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = get2d(canvas)
  ctx.drawImage(video, 0, 0, w, h)
  return canvas
}

function downscale(canvas: HTMLCanvasElement, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height))
  if (scale >= 1) return canvas
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(canvas.width * scale))
  out.height = Math.max(1, Math.round(canvas.height * scale))
  const ctx = get2d(out)
  ctx.drawImage(canvas, 0, 0, out.width, out.height)
  return out
}

function grayscale(data: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(data.length / 4)
  for (let i = 0; i < out.length; i++) {
    const j = i * 4
    out[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]
  }
  return out
}

function boxBlur(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      out[i] = (
        src[i - w - 1] + src[i - w] + src[i - w + 1] +
        src[i - 1] + src[i] + src[i + 1] +
        src[i + w - 1] + src[i + w] + src[i + w + 1]
      ) / 9
    }
  }
  // Clamp borders to the nearest interior value so the Sobel pass does not
  // report a spurious edge along the canvas boundary.
  for (let y = 1; y < h - 1; y++) {
    out[y * w] = out[y * w + 1]
    out[y * w + w - 1] = out[y * w + w - 2]
  }
  for (let x = 0; x < w; x++) {
    out[x] = out[w + x]
    out[(h - 1) * w + x] = out[(h - 2) * w + x]
  }
  return out
}

function sobel(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const gx =
        -src[i - w - 1] - 2 * src[i - w] - src[i - w + 1] +
        src[i + w - 1] + 2 * src[i + w] + src[i + w + 1]
      const gy =
        -src[i - w - 1] - 2 * src[i - 1] - src[i + w - 1] +
        src[i - w + 1] + 2 * src[i + 1] + src[i + w + 1]
      out[i] = Math.sqrt(gx * gx + gy * gy)
    }
  }
  return out
}

interface HoughLine {
  rho: number
  theta: number
  score: number
}

function detectLines(mag: Float32Array, w: number, h: number): HoughLine[] {
  const diag = Math.ceil(Math.sqrt(w * w + h * h))
  const numTheta = 180
  const numRho = 2 * diag + 1
  const acc = new Float32Array(numTheta * numRho)
  const cosT = new Float64Array(numTheta)
  const sinT = new Float64Array(numTheta)
  for (let t = 0; t < numTheta; t++) {
    const rad = (t * Math.PI) / 180
    cosT[t] = Math.cos(rad)
    sinT[t] = Math.sin(rad)
  }

  const edgeThreshold = 60
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = mag[y * w + x]
      if (m < edgeThreshold) continue
      for (let t = 0; t < numTheta; t++) {
        const rho = Math.round(x * cosT[t] + y * sinT[t])
        acc[t * numRho + (rho + diag)] += m
      }
    }
  }

  let maxVote = 0
  for (let i = 0; i < acc.length; i++) if (acc[i] > maxVote) maxVote = acc[i]
  if (maxVote === 0) return []

  const lines: HoughLine[] = []
  const minVote = maxVote * 0.3
  const window = 4
  for (let t = 0; t < numTheta; t++) {
    for (let r = 0; r < numRho; r++) {
      const idx = t * numRho + r
      const v = acc[idx]
      if (v < minVote) continue
      let isMax = true
      for (let dt = -window; dt <= window && isMax; dt++) {
        for (let dr = -window; dr <= window; dr++) {
          if (dt === 0 && dr === 0) continue
          const nt = t + dt
          const nr = r + dr
          if (nt < 0 || nt >= numTheta || nr < 0 || nr >= numRho) continue
          if (acc[nt * numRho + nr] > v) {
            isMax = false
            break
          }
        }
      }
      if (isMax) {
        lines.push({ rho: r - diag, theta: (t * Math.PI) / 180, score: v })
      }
    }
  }
  return lines
}

function lineIntersection(a: HoughLine, b: HoughLine): Point | null {
  const c1 = Math.cos(a.theta)
  const s1 = Math.sin(a.theta)
  const c2 = Math.cos(b.theta)
  const s2 = Math.sin(b.theta)
  const det = c1 * s2 - c2 * s1
  if (Math.abs(det) < 1e-6) return null
  const x = (a.rho * s2 - b.rho * s1) / det
  const y = (b.rho * c1 - a.rho * c2) / det
  return { x, y }
}

function orderCorners(a: Point, b: Point, c: Point, d: Point): Quad {
  const pts = [a, b, c, d]
  const cx = (a.x + b.x + c.x + d.x) / 4
  const cy = (a.y + b.y + c.y + d.y) / 4
  const tl = pts.filter(p => p.x <= cx && p.y <= cy).sort((p, q) => (p.x + p.y) - (q.x + q.y))[0]
    ?? pts[0]
  const tr = pts.filter(p => p.x >= cx && p.y <= cy).sort((p, q) => (q.x - p.y) - (p.x - q.y))[0]
    ?? pts[1]
  const br = pts.filter(p => p.x >= cx && p.y >= cy).sort((p, q) => (q.x + q.y) - (p.x + p.y))[0]
    ?? pts[2]
  const bl = pts.filter(p => p.x <= cx && p.y >= cy).sort((p, q) => (q.y - p.x) - (p.y - q.x))[0]
    ?? pts[3]
  return { tl, tr, br, bl }
}

function quadArea(q: Quad): number {
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  return Math.abs(cross(q.tl, q.tr, q.br)) / 2 + Math.abs(cross(q.tl, q.br, q.bl)) / 2
}

export function detectDocumentQuad(canvas: HTMLCanvasElement): Quad | null {
  const small = downscale(canvas, 360)
  const w = small.width
  const h = small.height
  const ctx = get2d(small)
  const img = ctx.getImageData(0, 0, w, h)
  const gray = grayscale(img.data)
  const blurred = boxBlur(gray, w, h)
  const mag = sobel(blurred, w, h)
  const lines = detectLines(mag, w, h)
  if (lines.length < 4) return null

  const horizontals = lines
    .filter(l => l.theta > Math.PI / 4 && l.theta < (3 * Math.PI) / 4)
    .map(l => ({ ...l, pos: l.rho / Math.sin(l.theta) }))
  const verticals = lines
    .filter(l => l.theta < Math.PI / 4 || l.theta > (3 * Math.PI) / 4)
    .map(l => ({ ...l, pos: l.rho / Math.cos(l.theta) }))

  if (horizontals.length < 2 || verticals.length < 2) return null

  horizontals.sort((a, b) => a.pos - b.pos)
  verticals.sort((a, b) => a.pos - b.pos)

  const top = horizontals[0]
  const bottom = horizontals[horizontals.length - 1]
  const left = verticals[0]
  const right = verticals[verticals.length - 1]

  const tl = lineIntersection(top, left)
  const tr = lineIntersection(top, right)
  const br = lineIntersection(bottom, right)
  const bl = lineIntersection(bottom, left)
  if (!tl || !tr || !br || !bl) return null

  const scale = canvas.width / w
  const s = (p: Point): Point => ({ x: p.x * scale, y: p.y * scale })
  const quad = orderCorners(s(tl), s(tr), s(br), s(bl))
  const area = quadArea(quad)
  const frameArea = canvas.width * canvas.height
  const areaRatio = area / frameArea

  if (!(areaRatio > 0.12 && areaRatio < 0.98)) return null

  const margin = 0.25
  for (const p of [quad.tl, quad.tr, quad.br, quad.bl]) {
    if (p.x < -canvas.width * margin || p.x > canvas.width * (1 + margin)) return null
    if (p.y < -canvas.height * margin || p.y > canvas.height * (1 + margin)) return null
  }

  return quad
}

function computeHomography(src: Point[], dst: Point[]): number[] | null {
  const A: number[][] = []
  const b: number[] = []
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i]
    const { x: u, y: v } = dst[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    b.push(v)
  }
  const n = 8
  const M = A.map((row, i) => [...row, b[i]])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r
    }
    if (Math.abs(M[pivot][col]) < 1e-10) return null
    ;[M[col], M[pivot]] = [M[pivot], M[col]]
    for (let r = 0; r < n; r++) {
      if (r === col) continue
      const factor = M[r][col] / M[col][col]
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c]
    }
  }
  const h = new Array(n).fill(0)
  for (let i = 0; i < n; i++) {
    if (Math.abs(M[i][i]) < 1e-10) return null
    h[i] = M[i][n] / M[i][i]
  }
  return h
}

function invert3x3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  if (Math.abs(det) < 1e-10) return m
  const inv = 1 / det
  return [
    (e * i - f * h) * inv,
    (c * h - b * i) * inv,
    (b * f - c * e) * inv,
    (f * g - d * i) * inv,
    (a * i - c * g) * inv,
    (c * d - a * f) * inv,
    (d * h - e * g) * inv,
    (b * g - a * h) * inv,
    (a * e - b * d) * inv,
  ]
}

export function cropPerspective(canvas: HTMLCanvasElement, quad: Quad): HTMLCanvasElement {
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  const wTop = dist(quad.tl, quad.tr)
  const wBottom = dist(quad.bl, quad.br)
  const hLeft = dist(quad.tl, quad.bl)
  const hRight = dist(quad.tr, quad.br)
  const outW = Math.round(Math.max(wTop, wBottom))
  const outH = Math.round(Math.max(hLeft, hRight))

  const scale = Math.min(1, MAX_SIDE / Math.max(outW, outH))
  const W = Math.max(1, Math.round(outW * scale))
  const H = Math.max(1, Math.round(outH * scale))

  const src = [quad.tl, quad.tr, quad.br, quad.bl]
  const dst = [
    { x: 0, y: 0 },
    { x: W - 1, y: 0 },
    { x: W - 1, y: H - 1 },
    { x: 0, y: H - 1 },
  ]
  const Hmat = computeHomography(src, dst)
  if (!Hmat) return downscale(canvas, MAX_SIDE)
  const inv = invert3x3([Hmat[0], Hmat[1], Hmat[2], Hmat[3], Hmat[4], Hmat[5], Hmat[6], Hmat[7], 1])

  const srcCtx = get2d(canvas)
  const srcData = srcCtx.getImageData(0, 0, canvas.width, canvas.height).data

  const out = document.createElement('canvas')
  out.width = W
  out.height = H
  const outCtx = get2d(out)
  const outImage = outCtx.createImageData(W, H)
  const od = outImage.data

  const sw = canvas.width
  const sh = canvas.height

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const z = inv[6] * x + inv[7] * y + inv[8]
      const sx = (inv[0] * x + inv[1] * y + inv[2]) / z
      const sy = (inv[3] * x + inv[4] * y + inv[5]) / z
      const xi = Math.min(sw - 1, Math.max(0, Math.floor(sx)))
      const yi = Math.min(sh - 1, Math.max(0, Math.floor(sy)))
      const si = (yi * sw + xi) * 4
      const di = (y * W + x) * 4
      od[di] = srcData[si]
      od[di + 1] = srcData[si + 1]
      od[di + 2] = srcData[si + 2]
      od[di + 3] = 255
    }
  }
  outCtx.putImageData(outImage, 0, 0)
  return out
}

function percentileFromHist(hist: Uint32Array, total: number, p: number): number {
  const target = total * p
  let cum = 0
  for (let i = 0; i < 256; i++) {
    cum += hist[i]
    if (cum >= target) return i
  }
  return 255
}

function percentileStretch(gray: Float32Array): Float32Array {
  const n = gray.length
  const hist = new Uint32Array(256)
  for (let i = 0; i < n; i++) {
    hist[Math.min(255, Math.max(0, Math.round(gray[i])))]++
  }
  const lo = percentileFromHist(hist, n, 0.02)
  const hi = percentileFromHist(hist, n, 0.98)
  const range = Math.max(1, hi - lo)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    out[i] = ((gray[i] - lo) / range) * 255
  }
  return out
}

function otsuThreshold(gray: Float32Array): number {
  const hist = new Float64Array(256)
  const n = gray.length
  for (let i = 0; i < n; i++) hist[Math.min(255, Math.max(0, Math.round(gray[i])))]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0
  let wB = 0
  let maxVar = 0
  let threshold = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (wB === 0) continue
    const wF = n - wB
    if (wF === 0) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > maxVar) {
      maxVar = between
      threshold = t
    }
  }
  return threshold
}

function enhanceWithFilter(data: Uint8ClampedArray, w: number, h: number, filter: ScanFilter): Uint8ClampedArray {
  if (filter === 'color') return data
  let gray = grayscale(data)
  if (filter === 'magic') {
    gray = percentileStretch(gray)
  }
  const out = new Uint8ClampedArray(w * h * 4)
  if (filter === 'bw') {
    const threshold = otsuThreshold(gray)
    for (let i = 0; i < w * h; i++) {
      const v = gray[i] > threshold ? 255 : 0
      const j = i * 4
      out[j] = v
      out[j + 1] = v
      out[j + 2] = v
      out[j + 3] = 255
    }
    return out
  }
  for (let i = 0; i < w * h; i++) {
    const v = gray[i]
    const j = i * 4
    out[j] = v
    out[j + 1] = v
    out[j + 2] = v
    out[j + 3] = 255
  }
  return out
}

export function enhanceScan(canvas: HTMLCanvasElement, filter: ScanFilter): HTMLCanvasElement {
  if (filter === 'color') return downscale(canvas, MAX_SIDE)
  const small = downscale(canvas, MAX_SIDE)
  const w = small.width
  const h = small.height
  const ctx = get2d(small)
  const img = ctx.getImageData(0, 0, w, h)
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const outCtx = get2d(out)
  const outImage = outCtx.createImageData(w, h)
  outImage.data.set(enhanceWithFilter(img.data, w, h, filter))
  outCtx.putImageData(outImage, 0, 0)
  return out
}

export function canvasToDataUrl(canvas: HTMLCanvasElement, quality = 0.85): string {
  return canvas.toDataURL('image/jpeg', quality)
}
