import { useEffect, useRef } from 'react'
import styles from './Artwork.module.css'
import { loadPicture, paint } from './paint'
import { brightestBehindRail } from './ramp'

/** A size from the tokens in pixels. They are built as shares of the root's font size. */
function cssNumber(name: string): number {
  const root = getComputedStyle(document.documentElement)
  return Number.parseFloat(root.getPropertyValue(name)) * Number.parseFloat(root.fontSize)
}

/** The picture behind the window, in the colours of the accent (DESIGN.md section 9). */
interface ArtworkProps {
  url: string
  accent: string
  bare?: boolean
  /** Rail and status bar grow with it. */
  size?: string
}

export function Artwork({ url, accent, bare, size }: ArtworkProps) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let current = true
    let waiting = 0

    const draw = async () => {
      const picture = await loadPicture(url)
      const target = canvas.current
      if (!current || !target) return
      const density = Math.min(window.devicePixelRatio, 1.5)
      target.width = Math.round(window.innerWidth * density)
      target.height = Math.round(window.innerHeight * density)
      const rail = cssNumber('--rail-width') * density
      const floor =
        target.height -
        (cssNumber('--status-above') + cssNumber('--status-height') + cssNumber('--status-below')) *
          density
      const ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim()
      paint(
        target,
        picture,
        accent,
        // Without rail and status bar, every text stands on a card of its own.
        bare
          ? undefined
          : {
              covers: (x, y) => x < rail || y >= floor,
              limit: brightestBehindRail(accent, ground),
            },
      )
    }
    const show = () => {
      draw().catch((error: unknown) => {
        // The page works without its picture, so nobody is interrupted for it.
        console.error('The background picture could not be drawn.', error)
      })
    }
    const later = () => {
      window.clearTimeout(waiting)
      waiting = window.setTimeout(show, 150)
    }

    show()
    window.addEventListener('resize', later)
    return () => {
      current = false
      window.clearTimeout(waiting)
      window.removeEventListener('resize', later)
    }
  }, [url, accent, bare, size])

  return <canvas ref={canvas} className={styles.artwork} aria-hidden="true" />
}
