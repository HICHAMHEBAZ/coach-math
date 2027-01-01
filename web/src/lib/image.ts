import type { Crop } from '../components/Cropper'

const MAX_SIDE = 1600

/** Crops and shrinks on a canvas. Re-encoding drops EXIF (place, date, device). */
export function toJpeg(image: HTMLImageElement, crop: Crop): Promise<Blob> {
  const sw = crop.w * image.naturalWidth
  const sh = crop.h * image.naturalHeight
  const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw * scale))
  canvas.height = Math.max(1, Math.round(sh * scale))
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('canvas'))
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, crop.x * image.naturalWidth, crop.y * image.naturalHeight, sw, sh, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode'))), 'image/jpeg', 0.85),
  )
}
