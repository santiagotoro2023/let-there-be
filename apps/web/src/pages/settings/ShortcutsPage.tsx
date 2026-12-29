import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShortcutList, type ShortcutLine } from '../../app/help/useShortcutList'
import { shownKeys } from '../../app/keys'
import { setPreferences, usePreferences, usePreferenceState } from '../../app/preferences'
import { Stage } from '../../app/shell'
import { Button, Card, Dialog, KeyHint, Row, Section, Switch, toast } from '../../ui'
import { pressedKeys } from './pressed'
import styles from './settings.module.css'

const save = (keys: Record<string, string>) => {
  setPreferences({ keys: Object.keys(keys).length > 0 ? keys : null })
}

/** Every shortcut, and other keys for it (docs/CUSTOMISING.md section 2). */
export function ShortcutsPage() {
  const { t } = useTranslation()
  const { keys, singleKeys } = usePreferences()
  const { isChanged, isLocked } = usePreferenceState()
  const lines = useShortcutList()
  const [asked, setAsked] = useState<ShortcutLine>()
  const locked = isLocked('keys')

  const reset = ({ id, standard }: ShortcutLine) => {
    save(
      Object.fromEntries(
        // Whatever has these keys in the meantime gives them back.
        Object.entries(keys).filter(([other, key]) => other !== id && (!key || key !== standard)),
      ),
    )
  }

  return (
    <Stage
      width="settings"
      title={t('settings.pages.shortcuts')}
      description={t('shortcuts.text')}
      actions={
        <Button
          icon="undo"
          disabled={!isChanged('keys') && !isChanged('singleKeys')}
          onClick={() => {
            setPreferences({ keys: null, singleKeys: null })
            toast.done(t('shortcuts.isDefault'), {
              undo: () => {
                setPreferences({ keys, singleKeys })
              },
            })
          }}
        >
          {t('home.standard')}
        </Button>
      }
    >
      <Card>
        <Row
          title={t('appearance.singleKeys')}
          description={isLocked('singleKeys') ? t('appearance.locked') : t('shortcuts.singleText')}
          end={
            <Switch
              label={t('appearance.singleKeys')}
              checked={singleKeys}
              disabled={isLocked('singleKeys')}
              onChange={(on) => {
                setPreferences({ singleKeys: on })
              }}
            />
          }
        />
      </Card>
      {(['everywhere', 'pages'] as const).map((part) => (
        <Section
          key={part}
          title={t(`help.groups.${part}`)}
          {...(locked && { description: t('appearance.locked') })}
        >
          <Card>
            {lines
              .filter(({ group }) => group === part)
              .map((line) => {
                const { id, name, key } = line
                const now = key ? <KeyHint keys={shownKeys(key) ?? []} /> : t('shortcuts.none')
                return (
                  <Row
                    key={id}
                    title={name}
                    changed={
                      keys[id] === undefined || locked
                        ? undefined
                        : {
                            label: t('appearance.reset', { name }),
                            onReset: () => {
                              reset(line)
                            },
                          }
                    }
                    end={
                      locked ? (
                        now
                      ) : (
                        <Button
                          size="small"
                          onClick={() => {
                            setAsked(line)
                          }}
                        >
                          <span className="visuallyHidden">
                            {t('shortcuts.changeOf', {
                              name,
                              keys: shownKeys(key)?.join(' ') ?? t('shortcuts.none'),
                            })}
                          </span>
                          <span aria-hidden="true">{now}</span>
                        </Button>
                      )
                    }
                  />
                )
              })}
          </Card>
        </Section>
      ))}
      {asked && (
        <KeysDialog
          line={asked}
          lines={lines}
          onClose={() => {
            setAsked(undefined)
          }}
        />
      )}
    </Stage>
  )
}

/** Listens until somebody has pressed what they want. */
function KeysDialog({
  line: { id, name, key: before },
  lines,
  onClose,
}: {
  line: ShortcutLine
  lines: readonly ShortcutLine[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { keys, singleKeys } = usePreferences()
  const [pressed, setPressed] = useState('')
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.repeat) return
      const next = pressedKeys(event, pressed)
      if (next === undefined) return
      // The page below must not follow the shortcut that somebody tries here.
      event.preventDefault()
      event.stopPropagation()
      setPressed(next)
    }
    window.addEventListener('keydown', listen, { capture: true })
    return () => {
      window.removeEventListener('keydown', listen, { capture: true })
    }
  }, [pressed])

  const whole = pressed !== '' && pressed !== 'g'
  const other = whole ? lines.find((line) => line.id !== id && line.key === pressed) : undefined
  const isSingle = whole && !/^(ctrl|alt) /.test(pressed)
  const choose = (key: string) => {
    const rest = Object.entries(keys).map(([one, its]) => [one, key && its === key ? '' : its])
    save({ ...(Object.fromEntries(rest) as Record<string, string>), [id]: key })
    onClose()
  }
  const note = other
    ? t('shortcuts.taken', { name: other.name })
    : isSingle && !singleKeys
      ? t('shortcuts.isOff')
      : pressed === 'g'
        ? t('shortcuts.oneMore')
        : ''

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('shortcuts.ask', { name })}
      description={t('shortcuts.askText')}
      actions={
        <>
          {before && (
            <Button
              look="quiet"
              onClick={() => {
                choose('')
              }}
            >
              {t('shortcuts.remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button
            look="primary"
            disabled={!whole}
            onClick={() => {
              choose(pressed)
            }}
          >
            {t('shortcuts.save')}
          </Button>
        </>
      }
    >
      <div className={styles.pressed}>
        {pressed ? <KeyHint keys={shownKeys(pressed) ?? []} /> : t('shortcuts.waiting')}
      </div>
      <p className={styles.pressedNote} aria-live="polite">
        <span className="visuallyHidden">{shownKeys(pressed)?.join(' ')} </span>
        {note}
      </p>
    </Dialog>
  )
}
