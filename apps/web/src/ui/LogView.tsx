import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { cx } from './cx'
import styles from './LogView.module.css'
import { rem, scaleNow } from './scale'

export interface LogLine {
  id: string | number
  /** Written out already, for example "14:03:22". */
  time?: string
  text: string
  tone?: 'warn' | 'bad'
}

interface LogViewProps {
  label: string
  lines: readonly LogLine[]
  height?: number | string
}

/** Draws only what is visible. Follows new lines until somebody scrolls up. */
export function LogView({ label, lines, height = 320 }: LogViewProps) {
  const { t } = useTranslation()
  const scroll = useRef<HTMLDivElement>(null)
  const [following, setFollowing] = useState(true)
  // The list measures itself and changes without React knowing, so React must not cache this part.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtual = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 20 * scaleNow(),
    getItemKey: (index) => lines[index]?.id ?? index,
    overscan: 20,
  })
  const total = virtual.getTotalSize()

  // `total` too: a line that wraps is measured only after it was drawn.
  useEffect(() => {
    const element = scroll.current
    if (following && element) element.scrollTop = element.scrollHeight
  }, [following, lines.length, total])

  return (
    <div className={styles.log} style={{ height: rem(height) }}>
      <div
        ref={scroll}
        className={styles.scroll}
        role="log"
        aria-label={label}
        // Read on request only. Hundreds of lines would drown everything else.
        aria-live="off"
        tabIndex={0}
        onScroll={(event) => {
          const { scrollTop, clientHeight, scrollHeight } = event.currentTarget
          setFollowing(scrollHeight - scrollTop - clientHeight < 24)
        }}
      >
        <div className={styles.lines} style={{ height: total }}>
          {virtual.getVirtualItems().map((item) => {
            const line = lines[item.index]
            if (!line) return null
            return (
              <div
                key={item.key}
                ref={virtual.measureElement}
                data-index={item.index}
                className={styles.line}
                style={{ transform: `translateY(${String(item.start)}px)` }}
              >
                {line.time && <span className={styles.time}>{line.time}</span>}
                <span className={cx(styles.text, line.tone && styles[line.tone])}>{line.text}</span>
              </div>
            )
          })}
        </div>
      </div>
      {!following && (
        <Button
          size="small"
          icon="arrow-down"
          className={styles.newest}
          onClick={() => {
            setFollowing(true)
          }}
        >
          {t('ui.newest')}
        </Button>
      )}
    </div>
  )
}
