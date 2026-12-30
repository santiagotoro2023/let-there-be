import type { App, OpenedConsole } from '@let-there-be/shared'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../app/problems'
import { useLocale } from '../i18n/format'
import { Cancelled, refusal } from '../server/api'
import { mayNotStay, openConsole, sitAt } from '../server/console'
import {
  Button,
  Dialog,
  EmptyState,
  layouts,
  pressesFor,
  RemoteScreen,
  Select,
  soon,
  Terminal,
  TextArea,
  type Layout,
  type ScreenHands,
} from '../ui'
import styles from './Console.module.css'

/** Whoever only passes by with the arrow keys opens nothing. */
const passingByMs = 250

function TypeDialog({ hands, onClose }: { hands: ScreenHands; onClose: () => void }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const [text, setText] = useState('')
  const [layout, setLayout] = useState<Layout>(
    !locale.startsWith('de') ? 'us' : locale.startsWith('de-CH') ? 'ch' : 'de',
  )
  const { presses, missing } = pressesFor(text, layout)
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('console.typeTitle')}
      description={t('console.typeText')}
      actions={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button
            look="primary"
            disabled={presses.length === 0 || missing.length > 0}
            onClick={() => {
              onClose()
              void hands.type(presses)
            }}
          >
            {t('console.type')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <TextArea
          label={t('console.text')}
          value={text}
          code
          rows={6}
          onChange={(event) => {
            setText(event.target.value)
          }}
          error={
            missing.length > 0 ? t('console.noKey', { letters: missing.join(' ') }) : undefined
          }
        />
        <Select
          label={t('console.layout')}
          value={layout}
          onChange={setLayout}
          options={layouts.map((value) => ({ value, label: t(`console.layouts.${value}`) }))}
          help={t('console.layoutText')}
        />
      </div>
    </Dialog>
  )
}

interface ConsoleProps {
  app: App
  /** One of the consoles that the app's connector offers. */
  id: string
  input: Record<string, string>
  /** What it is a console of. */
  name: string
  /** What to know before typing. */
  note?: string
  /** Leads to where the key of the app can be given more rights, if one is missing. */
  moreRights?: ReactNode
  /** Stands left of the buttons. */
  children?: ReactNode
}

/** The console of something in an app: a screen or a terminal, whichever it is. */
export function Console({ app, id, input, name, note, moreRights, children }: ConsoleProps) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const frame = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<OpenedConsole>()
  const [ended, setEnded] = useState<{ why: string; lacksRight?: boolean }>()
  const [hands, setHands] = useState<ScreenHands>()
  const [isTyping, setTyping] = useState(false)
  const [round, setRound] = useState(0)
  const open = useEffectEvent(() => {
    let isLeaving = false
    openConsole(app, id, input).then(
      (found) => {
        if (!isLeaving) setOpened(found)
      },
      (error: unknown) => {
        if (isLeaving) return
        setEnded({
          why: error instanceof Cancelled ? t('console.ended') : say(error),
          lacksRight: refusal(error)?.permission !== undefined,
        })
      },
    )
    return () => {
      isLeaving = true
    }
  })
  useEffect(() => soon(() => open(), passingByMs), [round])
  const label = t('console.of', { name })
  const line = {
    label,
    connect: () => sitAt(opened?.token ?? ''),
    onEnd: (code: number) => {
      setHands(undefined)
      setTyping(false)
      setOpened(undefined)
      setEnded({ why: t(code === mayNotStay ? 'console.mayNotStay' : 'console.ended') })
    },
  }
  return (
    <div
      ref={frame}
      className={styles.frame}
      onKeyDownCapture={(event) => {
        // Everything else belongs to the machine, also Tab. So there has to be a way out.
        if (event.key !== 'Home' || !event.ctrlKey || !event.altKey) return
        event.preventDefault()
        event.stopPropagation()
        bar.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
      }}
    >
      <div ref={bar} className={styles.bar}>
        <div className={styles.which}>{children}</div>
        {opened?.kind === 'screen' && (
          <>
            <Button
              disabled={!hands}
              onClick={() => {
                hands?.ctrlAltDelete()
                hands?.focus()
              }}
            >
              Ctrl Alt Del
            </Button>
            <Button
              disabled={!hands}
              onClick={() => {
                setTyping(true)
              }}
            >
              {t('console.typeTitle')}
            </Button>
          </>
        )}
        <Button
          disabled={!opened}
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen()
            else void frame.current?.requestFullscreen()
          }}
        >
          {t('console.full')}
        </Button>
      </div>
      {ended !== undefined ? (
        <EmptyState
          title={t('console.endedTitle')}
          text={ended.why}
          action={
            ended.lacksRight && moreRights ? (
              moreRights
            ) : (
              <Button
                icon="reload"
                onClick={() => {
                  setEnded(undefined)
                  setRound(round + 1)
                }}
              >
                {t('console.again')}
              </Button>
            )
          }
        />
      ) : !opened ? (
        <div className={styles.nothing} aria-busy>
          <p className={styles.wait}>{t('console.opening')}</p>
        </div>
      ) : opened.kind === 'screen' ? (
        <RemoteScreen
          key={opened.token}
          {...line}
          password={opened.password ?? ''}
          onOpen={setHands}
        />
      ) : (
        <Terminal key={opened.token} {...line} />
      )}
      {opened && (
        <p className={styles.hint}>{[note, t('console.wayOut')].filter(Boolean).join(' ')}</p>
      )}
      {isTyping && hands && (
        <TypeDialog
          hands={hands}
          onClose={() => {
            setTyping(false)
            hands.focus()
          }}
        />
      )}
    </div>
  )
}
