import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import styles from './PictureStrip.module.css'

interface PictureStripProps<Value extends string> {
  label: string
  value: Value
  onChange: (value: Value) => void
  options: readonly {
    value: Value
    label: string
    /** Without a picture, the label is written on the tile. */
    picture?: ReactNode
    /** Writes the label over the picture, if that alone does not say what the tile does. */
    named?: boolean
  }[]
  backLabel: string
  onwardLabel: string
}

/** Pictures side by side, of which one is chosen. Scrolls sideways if there are more than fit. */
export function PictureStrip<Value extends string>(props: PictureStripProps<Value>) {
  const { label, value, onChange, options, backLabel, onwardLabel } = props
  const strip = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ back: false, onward: false })

  const look = useCallback(() => {
    const element = strip.current
    if (!element) return
    const { scrollLeft, clientWidth, scrollWidth } = element
    setMore({ back: scrollLeft > 4, onward: scrollLeft + clientWidth < scrollWidth - 4 })
  }, [])

  useEffect(() => {
    const element = strip.current
    if (!element) return
    const observer = new ResizeObserver(look)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [look])

  const scroll = (direction: 1 | -1) => {
    const element = strip.current
    element?.scrollBy({ left: direction * element.clientWidth * 0.8, behavior: 'smooth' })
  }

  return (
    <div className={styles.strip}>
      <ToggleGroup
        ref={strip}
        className={styles.pictures}
        aria-label={label}
        value={[value]}
        onValueChange={([next]: Value[]) => {
          if (next) onChange(next)
        }}
        onScroll={look}
      >
        {options.map((option) => (
          <Toggle
            key={option.value}
            value={option.value}
            className={styles.picture}
            {...(option.picture !== undefined && { 'aria-label': option.label })}
          >
            {option.picture}
            {option.picture === undefined && <span className={styles.words}>{option.label}</span>}
            {option.named && (
              <span className={styles.caption} aria-hidden="true">
                {option.label}
              </span>
            )}
          </Toggle>
        ))}
      </ToggleGroup>
      {/* For the mouse only: with the keyboard, the strip follows the focus. */}
      {more.back && (
        <button
          type="button"
          className={styles.back}
          aria-label={backLabel}
          tabIndex={-1}
          onClick={() => {
            scroll(-1)
          }}
        >
          <Icon name="chevron-left" size={16} />
        </button>
      )}
      {more.onward && (
        <button
          type="button"
          className={styles.onward}
          aria-label={onwardLabel}
          tabIndex={-1}
          onClick={() => {
            scroll(1)
          }}
        >
          <Icon name="chevron-right" size={16} />
        </button>
      )}
    </div>
  )
}
