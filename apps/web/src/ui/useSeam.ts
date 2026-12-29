import { useRef, useState, type PointerEvent } from 'react'
import { scaleNow } from './scale'

interface SeamProps {
  /** Asked when somebody takes hold of it. In pixels as in DESIGN.md. */
  widthNow: () => number
  limits: { min: number; max: number }
  /** While it is dragged, and once more when it is let go. */
  onWidth: (width: number, done: boolean) => void
}

export const within = ({ min, max }: SeamProps['limits'], width: number): number =>
  Math.round(Math.min(max, Math.max(min, width)))

/** An edge that can be dragged sideways: of the list panel, or of a column. */
export function useSeam({ widthNow, limits, onWidth }: SeamProps) {
  const from = useRef<{ x: number; width: number }>(null)
  const [dragging, setDragging] = useState(false)
  const move = (event: PointerEvent, done: boolean) => {
    if (!from.current) return
    const { x, width } = from.current
    onWidth(within(limits, width + (event.clientX - x) / scaleNow()), done)
  }
  const stop = (event: PointerEvent) => {
    move(event, true)
    from.current = null
    setDragging(false)
  }
  return {
    'data-dragging': dragging ? '' : undefined,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      from.current = { x: event.clientX, width: widthNow() }
      setDragging(true)
    },
    onPointerMove: (event: PointerEvent) => {
      move(event, false)
    },
    onPointerUp: stop,
    onPointerCancel: stop,
  }
}
