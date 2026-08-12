export type FilterType = 'none' | 'bw' | 'grayscale' | 'contrast'

export async function applyFilterToImage(dataUrl: string, filter: FilterType): Promise<string> {
  if (filter === 'none') return dataUrl

  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const data = imageData.data

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i]
        const g = data[i + 1]
        const b = data[i + 2]

        if (filter === 'grayscale' || filter === 'bw') {
          // Luma formula
          const gray = r * 0.299 + g * 0.587 + b * 0.114
          
          if (filter === 'bw') {
            const threshold = 140
            const bw = gray > threshold ? 255 : 0
            data[i] = bw
            data[i + 1] = bw
            data[i + 2] = bw
          } else {
            data[i] = gray
            data[i + 1] = gray
            data[i + 2] = gray
          }
        } else if (filter === 'contrast') {
          // Increase contrast
          const factor = (259 * (128 + 255)) / (255 * (259 - 128))
          data[i] = factor * (r - 128) + 128
          data[i + 1] = factor * (g - 128) + 128
          data[i + 2] = factor * (b - 128) + 128
        }
      }

      ctx.putImageData(imageData, 0, 0)
      resolve(canvas.toDataURL('image/jpeg', 0.9))
    }
    img.src = dataUrl
  })
}
