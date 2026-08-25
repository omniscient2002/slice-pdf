import { describe, it, expect } from 'vitest'
import { enhanceScan, cropPerspective, detectDocumentQuad, canvasToDataUrl, Quad } from './documentScan'
import { createCanvas } from '@napi-rs/canvas'

function makeCanvas(w: number, h: number, draw?: (ctx: any) => void) {
  const canvas: any = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  if (draw) draw(ctx)
  return canvas as any
}

describe('documentScan', () => {
  it('enhanceScan "bw" produces a pure black/white image', () => {
    const canvas = makeCanvas(64, 64, (ctx) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 64, 64)
      ctx.fillStyle = '#000000'
      ctx.fillRect(16, 16, 32, 32)
    })
    const out = enhanceScan(canvas, 'bw')
    const ctx = out.getContext('2d')!
    const data = ctx.getImageData(0, 0, out.width, out.height).data
    for (let i = 0; i < data.length; i += 4) {
      expect([0, 255]).toContain(data[i])
    }
  })

  it('enhanceScan "magic" produces a grayscale image (r=g=b)', () => {
    const canvas = makeCanvas(64, 64, (ctx) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 64, 64)
      ctx.fillStyle = '#336699'
      ctx.fillRect(8, 8, 48, 48)
    })
    const out = enhanceScan(canvas, 'magic')
    const ctx = out.getContext('2d')!
    const data = ctx.getImageData(0, 0, out.width, out.height).data
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBe(data[i + 1])
      expect(data[i + 1]).toBe(data[i + 2])
    }
  })

  it('enhanceScan "color" preserves dimensions (no upscale)', () => {
    const canvas = makeCanvas(100, 80)
    const out = enhanceScan(canvas, 'color')
    expect(out.width).toBe(100)
    expect(out.height).toBe(80)
  })

  it('cropPerspective maps a full-frame quad to the source dimensions', () => {
    const w = 120
    const h = 90
    const canvas = makeCanvas(w, h, (ctx) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
    })
    const quad: Quad = {
      tl: { x: 0, y: 0 },
      tr: { x: w, y: 0 },
      br: { x: w, y: h },
      bl: { x: 0, y: h },
    }
    const out = cropPerspective(canvas, quad)
    expect(out.width).toBeGreaterThan(0)
    expect(out.height).toBeGreaterThan(0)
    expect(Math.abs(out.width - w)).toBeLessThanOrEqual(1)
    expect(Math.abs(out.height - h)).toBeLessThanOrEqual(1)
  })

  it('detectDocumentQuad returns null on a blank canvas', () => {
    const canvas = makeCanvas(200, 200, (ctx) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 200, 200)
    })
    expect(detectDocumentQuad(canvas)).toBeNull()
  })

  it('detectDocumentQuad finds a document on a contrasting background', () => {
    const canvas = makeCanvas(300, 300, (ctx) => {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, 300, 300)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(60, 60, 180, 180)
    })
    const quad = detectDocumentQuad(canvas)
    expect(quad).not.toBeNull()
    expect(quad!.tl.x).toBeLessThan(quad!.br.x)
    expect(quad!.tl.y).toBeLessThan(quad!.br.y)
  })

  it('canvasToDataUrl returns a JPEG data URL', () => {
    const canvas = makeCanvas(32, 32, (ctx) => {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, 32, 32)
    })
    const url = canvasToDataUrl(canvas, 0.8)
    expect(url.startsWith('data:image/jpeg')).toBe(true)
  })
})
