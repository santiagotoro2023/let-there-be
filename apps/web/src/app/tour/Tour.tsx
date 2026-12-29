import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { call } from '../../server/api'
import { loadSession, useViewer } from '../session'
import { Button } from '../../ui'
import { tourSteps, type TourStep } from './steps'
import { endTour, showStep, startTour, useTour } from './tour'
import styles from './Tour.module.css'

interface Box {
  top: number
  left: number
  width: number
  height: number
}

const rim = 6
const gap = 12
const card = { width: 320, height: 190 }
/** How long a page gets to show the target. */
const patience = 1500

/** Follows the target while the page moves. Null: it is not there. */
function useTarget(step: TourStep | undefined, path: string): Box | null | undefined {
  const [found, setFound] = useState<{ id: string; box: Box | null }>()
  const id = step?.id
  const page = step?.page
  useEffect(() => {
    if (!id || (page && page !== path)) return
    const started = performance.now()
    let frame = 0
    let last = ''
    const look = () => {
      const rect = document.querySelector(`[data-tour="${id}"]`)?.getBoundingClientRect()
      if (rect && rect.width > 0) {
        const { top, left, width, height } = rect
        const now = [top, left, width, height].join(' ')
        if (now !== last) setFound({ id, box: { top, left, width, height } })
        last = now
      } else if (last || performance.now() - started > patience) {
        setFound({ id, box: null })
        return
      }
      frame = requestAnimationFrame(look)
    }
    look()
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [id, page, path])
  return found?.id === id ? found?.box : undefined
}

/** Beside the target where there is room, and always completely in the window. */
function placeCard({ top, left, width, height }: Box) {
  const within = (value: number, size: number, room: number) =>
    Math.min(Math.max(value, gap), room - size - gap)
  const across = within(left + width / 2 - card.width / 2, card.width, window.innerWidth)
  const down = within(top + height / 2 - card.height / 2, card.height, window.innerHeight)
  const offset = rim + gap
  if (left + width + offset + card.width < window.innerWidth) {
    return { left: left + width + offset, top: down }
  }
  if (top + height + offset + card.height < window.innerHeight) {
    return { left: across, top: top + height + offset }
  }
  return { left: across, top: Math.max(gap, top - offset - card.height) }
}

/** The page is dimmed around the target, and the target itself still works. */
const around = ({ top, left, width, height }: Box): string => {
  const [t, l, b, r] = [top - rim, left - rim, top + height + rim, left + width + rim].map(
    (value) => `${String(Math.round(value))}px`,
  )
  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${[
    [l, t],
    [r, t],
    [r, b],
    [l, b],
    [l, t],
  ]
    .map((corner) => corner.join(' '))
    .join(', ')})`
}

export function Tour() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const { role, me } = useViewer()
  const place = useTour()
  const steps = tourSteps.filter(({ roles }) => roles.includes(role))
  const step = place === undefined ? undefined : steps[place]
  const box = useTarget(step, path)
  const next = useRef<HTMLButtonElement>(null)
  /** Whoever goes back over a missing target goes on in that direction. */
  const direction = useRef<1 | -1>(1)

  const isNew = !me.toured && !me.viewingAs
  useEffect(() => {
    if (!isNew) return
    startTour()
    // At its beginning, not at its end: whoever closes the page has had enough of it.
    call('POST', '/me/toured')
      .then(loadSession)
      .catch(() => undefined)
  }, [isNew, me.id])

  const go = (by: 1 | -1) => {
    if (place === undefined) return
    direction.current = by
    if (place + by >= steps.length) endTour()
    else if (place + by >= 0) showStep(place + by)
  }
  const page = step?.page
  useEffect(() => {
    if (page && page !== path) void navigate({ to: page })
    // Only when a step begins. During it, people may go where they like.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])
  const missing = box === null
  useEffect(() => {
    if (missing) go(direction.current)
  })
  const visible = Boolean(box)
  useEffect(() => {
    if (visible) next.current?.focus()
  }, [visible, place])

  if (!step || !box || place === undefined) return null
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') endTour()
    else if (event.key === 'ArrowRight') go(1)
    else if (event.key === 'ArrowLeft') go(-1)
    else if (event.key === 'Tab') {
      // The focus stays in the card. The target is reached with its own shortcut or the mouse.
      const buttons = [...event.currentTarget.querySelectorAll('button')]
      const now = buttons.findIndex((button) => button === document.activeElement)
      const to = (now + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length
      buttons[to]?.focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <>
      <div className={styles.dim} style={{ clipPath: around(box) }} />
      <div
        className={styles.ring}
        style={{
          top: box.top - rim,
          // The sidebar begins at the edge of the window.
          left: Math.max(2, box.left - rim),
          width: box.width + 2 * rim - Math.max(0, 2 + rim - box.left),
          height: box.height + 2 * rim,
        }}
      />
      <div
        role="dialog"
        aria-label={t('tour.title')}
        aria-describedby="tour-text"
        className={styles.card}
        style={{ ...placeCard(box), width: card.width }}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <p id="tour-text" className={styles.text} aria-live="polite">
          {t(`tour.steps.${step.id}`)}
        </p>
        <div className={styles.buttons}>
          <span className={styles.count}>
            {t('tour.count', { place: place + 1, count: steps.length })}
          </span>
          {place > 0 && (
            <Button
              size="small"
              onClick={() => {
                go(-1)
              }}
            >
              {t('setup.back')}
            </Button>
          )}
          <Button
            ref={next}
            size="small"
            look="primary"
            onClick={() => {
              go(1)
            }}
          >
            {place === steps.length - 1 ? t('home.done') : t('setup.next')}
          </Button>
        </div>
        {place < steps.length - 1 && (
          <Button size="small" look="quiet" className={styles.skip} onClick={endTour}>
            {t('tour.skip')}
          </Button>
        )}
      </div>
    </>
  )
}
