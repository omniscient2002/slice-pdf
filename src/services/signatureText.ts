/**
 * Renders a typed name into a transparent PNG so it can be stamped onto a
 * document.
 *
 * A hand-drawn signature cannot be described in a flow, but a typed one can:
 * "Jane Doe" is a parameter. Keeping this here means the flow never has to ask
 * the user to go and draw something that a line of text could have expressed.
 */
export async function typedSignatureDataUrl(
  text: string,
  options: { color?: string; font?: string } = {}
): Promise<string> {
  const label = text.trim()
  if (!label) throw new Error('Enter the signature text.')

  // Off-screen canvas; nothing here ever reaches the page.
  const scale = 3
  const fontSize = 64
  const font = options.font ?? '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive'
  const color = options.color ?? '#1b1a22'

  const measure = document.createElement('canvas')
  const mctx = measure.getContext('2d')
  if (!mctx) throw new Error('Cannot render a signature in this browser.')
  mctx.font = `${fontSize}px ${font}`

  const metrics = mctx.measureText(label)
  const width = Math.max(80, Math.ceil(metrics.width) + 32)
  const height = Math.ceil(fontSize * 1.8)

  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot render a signature in this browser.')

  ctx.scale(scale, scale)
  ctx.font = `${fontSize}px ${font}`
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 16, height / 2)

  return canvas.toDataURL('image/png')
}
