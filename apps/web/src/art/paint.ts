import { rgbBytes } from './colour'
import { rampOf } from './ramp'

/** One colour per brightness, 0 to 255, three bytes each. */
function tableOf(accent: string, limit = 1): Uint8ClampedArray {
  const ramp = rampOf(accent)
  const table = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i += 1) table.set(rgbBytes(ramp(Math.min(i / 255, limit))), i * 3)
  return table
}

export interface Held {
  /** Where the picture lies bare behind icons and text. */
  covers: (x: number, y: number) => boolean
  /** The brightest it may be there. */
  limit: number
}

/** Fills the canvas with a grey picture in the colours of the accent, cropped like `cover`. */
export function paint(
  canvas: HTMLCanvasElement,
  picture: HTMLImageElement,
  accent: string,
  held?: Held,
): void {
  const { width, height } = canvas
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context || width === 0 || height === 0) return
  const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight)
  const w = picture.naturalWidth * scale
  const h = picture.naturalHeight * scale
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h)

  const image = context.getImageData(0, 0, width, height)
  const { data } = image
  const open = tableOf(accent)
  const dim = held && held.limit < 1 ? tableOf(accent, held.limit) : open
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 4) {
      const table = dim !== open && held?.covers(x, y) ? dim : open
      const at = (data[i] ?? 0) * 3
      data[i] = table[at] ?? 0
      data[i + 1] = table[at + 1] ?? 0
      data[i + 2] = table[at + 2] ?? 0
    }
  }
  context.putImageData(image, 0, 0)
}

const loaded = new Map<string, Promise<HTMLImageElement>>()

/** Loads a picture once. A failed one can be tried again. */
export function loadPicture(url: string): Promise<HTMLImageElement> {
  const known = loaded.get(url)
  if (known) return known
  const picture = new Image()
  picture.src = url
  const waiting = picture.decode().then(() => picture)
  loaded.set(url, waiting)
  waiting.catch(() => loaded.delete(url))
  return waiting
}
