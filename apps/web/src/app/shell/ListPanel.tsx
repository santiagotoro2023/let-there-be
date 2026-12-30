import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cx, Icon, IconButton, KeyHint, type IconName, rem, useSeam, within } from '../../ui'
import { panelLimits, setPreferences, usePreferences } from '../preferences'
import { shownKeys, useKeys } from '../keys'
import { useShortcut } from '../shortcuts'
import { useMedia } from '../useMedia'
import styles from './Shell.module.css'

/** The panel's right edge. Can be dragged, or moved with the arrow keys. */
function Seam({
  width,
  onWidth,
}: {
  width: number
  onWidth: (width: number, done: boolean) => void
}) {
  const { t } = useTranslation()
  const seam = useSeam({ widthNow: () => width, limits: panelLimits, onWidth })
  return (
    <div
      className={styles.seam}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('shell.panelWidth')}
      aria-valuenow={width}
      aria-valuemin={panelLimits.min}
      aria-valuemax={panelLimits.max}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0
        if (step === 0) return
        event.preventDefault()
        onWidth(within(panelLimits, width + step), true)
      }}
      {...seam}
    />
  )
}

function Reveal({
  keys,
  takesFocus,
  onShow,
}: {
  keys: readonly string[] | undefined
  takesFocus: boolean
  onShow: () => void
}) {
  const { t } = useTranslation()
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Only a focus that got lost. A page may already have put it into its first field.
    if (takesFocus && document.activeElement === document.body) button.current?.focus()
  }, [takesFocus])
  return (
    <IconButton
      ref={button}
      className={styles.reveal}
      icon="layout"
      label={t('shell.showPanel')}
      keys={keys}
      onClick={onShow}
    />
  )
}

export interface ListPanelProps {
  title: string
  /** Up to two icon buttons beside the title. */
  tools?: ReactNode
  action?: { label: string; icon: IconName; keys?: readonly string[]; onSelect: () => void }
  children: ReactNode
}

/** Left part of the frame. Below 1280px it lies over the stage and is closed until asked for. */
export function ListPanel({ title, tools, action, children }: ListPanelProps) {
  const { t } = useTranslation()
  const { panelWidth, panelHidden, size } = usePreferences()
  const narrow = useMedia(`(width < ${String(12.8 * Number(size))}px)`)
  const [openedOver, setOpenedOver] = useState(false)
  const [dragged, setDragged] = useState<number>()
  const open = narrow ? openedOver : !panelHidden
  const width = dragged ?? panelWidth
  const list = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  /** Whoever was in the list is on the button that opens it afterwards, others stay where they are. */
  const [returns, setReturns] = useState(false)
  const path = useRouterState({ select: ({ location }) => location.pathname })
  /** Over the page, it would hide what somebody has just chosen in it. */
  const [shownAt, setShownAt] = useState(path)
  if (shownAt !== path) {
    setShownAt(path)
    if (openedOver) {
      setOpenedOver(false)
      setReturns(true)
    }
  }
  // Whoever comes from the search or an alert sees where they are.
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [path, open])

  const show = (next: boolean) => {
    const focused = document.activeElement
    setReturns(!next && (focused === document.body || !!panel.current?.contains(focused)))
    if (narrow) setOpenedOver(next)
    else setPreferences({ panelHidden: !next })
  }
  const key = useKeys().keyFor('panel')
  useShortcut(key, () => {
    show(!open)
  })
  useShortcut(narrow && open ? 'escape' : undefined, () => {
    show(false)
  })
  useShortcut(action?.keys?.join(' ').toLowerCase(), action?.onSelect ?? (() => undefined))

  if (!open) {
    return (
      <Reveal
        keys={shownKeys(key)}
        takesFocus={returns}
        onShow={() => {
          show(true)
        }}
      />
    )
  }

  return (
    <>
      {narrow && (
        <button
          type="button"
          className={styles.scrim}
          aria-label={t('shell.hidePanel')}
          tabIndex={-1}
          onClick={() => {
            show(false)
          }}
        />
      )}
      <aside
        ref={panel}
        className={cx(styles.panel, narrow && styles.over)}
        style={{ width: rem(width) }}
        aria-label={title}
      >
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>{title}</h2>
          {tools && <div className={styles.panelTools}>{tools}</div>}
        </div>
        {action && (
          <button type="button" className={styles.panelAction} onClick={action.onSelect}>
            <Icon name={action.icon} size={16} />
            <span className={styles.name}>{action.label}</span>
            {action.keys && <KeyHint keys={action.keys} />}
          </button>
        )}
        <div ref={list} className={styles.panelList}>
          {children}
        </div>
        <Seam
          width={width}
          onWidth={(next, done) => {
            setDragged(done ? undefined : next)
            if (done) setPreferences({ panelWidth: next })
          }}
        />
      </aside>
    </>
  )
}
