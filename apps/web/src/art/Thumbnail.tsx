import { useEffect, useRef } from 'react'
import { loadPicture, paint } from './paint'
import { thumbnailUrl, type PictureId } from './pictures'

/** Measured in reference/05, in CSS pixels. */
const width = 133
const height = 197

/** A small background picture in the colours of the accent, for choosing one. */
export function Thumbnail({ id, accent }: { id: PictureId; accent: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let current = true
    loadPicture(thumbnailUrl(id))
      .then((picture) => {
        if (current && canvas.current) paint(canvas.current, picture, accent)
      })
      .catch((error: unknown) => {
        console.error(`The picture ${id} could not be drawn.`, error)
      })
    return () => {
      current = false
    }
  }, [id, accent])

  return (
    <canvas
      ref={canvas}
      width={width * 2}
      height={height * 2}
      style={{ display: 'block', width: '100%', height: '100%' }}
      aria-hidden="true"
    />
  )
}
