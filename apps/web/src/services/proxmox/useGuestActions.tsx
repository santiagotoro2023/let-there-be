import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { changeGuest, power, type Guest } from '../../sample/lab'
import { ConfirmDialog, toast, type MenuGroups } from '../../ui'

type Asked = 'shutDown' | 'restart' | 'stop'

/** The power actions with their questions, by the levels of docs/SECURITY.md section 7. */
export function useGuestMenu(): {
  menuOf: (guest: Guest) => MenuGroups
  ask: (guest: Guest, what: Asked) => void
  start: (guest: Guest) => void
  snapshot: (guest: Guest) => void
  dialog: ReactNode
} {
  const { t } = useTranslation()
  const [asked, setAsked] = useState<{ guest: Guest; what: Asked }>()

  const start = ({ id, name }: Guest) => {
    power(id, 'start', () => {
      toast.done(t('machines.done.start', { name }))
    })
  }
  const snapshot = ({ id, name, snapshots }: Guest) => {
    const label = `${t('machines.snapshotName')}-${String(snapshots.length + 1)}`
    changeGuest(id, { snapshots: [{ name: label, text: '', minutesAgo: 0 }, ...snapshots] })
    toast.done(t('machines.done.snapshot', { name }), { description: label })
  }
  const run = () => {
    if (!asked) return
    const { guest, what } = asked
    setAsked(undefined)
    power(guest.id, what === 'restart' ? 'restart' : 'stop', () => {
      toast.done(t(`machines.done.${what}`, { name: guest.name }))
    })
  }
  const ask = (guest: Guest, what: Asked) => {
    setAsked({ guest, what })
  }

  const name = asked?.guest.name ?? ''
  const own = asked?.guest.own && asked.what !== 'restart'

  return {
    ask,
    start,
    snapshot,
    menuOf: (guest) => [
      {
        entries:
          guest.state === 'stopped'
            ? [
                {
                  label: t('machines.start'),
                  icon: 'play',
                  onSelect: () => {
                    start(guest)
                  },
                },
              ]
            : [
                {
                  label: t('machines.shutDown'),
                  icon: 'power',
                  disabled: guest.state !== 'running',
                  onSelect: () => {
                    ask(guest, 'shutDown')
                  },
                },
                {
                  label: t('machines.restart'),
                  icon: 'reload',
                  disabled: guest.state !== 'running',
                  onSelect: () => {
                    ask(guest, 'restart')
                  },
                },
              ],
      },
      {
        entries: [
          {
            label: t('machines.takeSnapshot'),
            icon: 'save',
            onSelect: () => {
              snapshot(guest)
            },
          },
        ],
      },
      ...(guest.state === 'stopped'
        ? []
        : [
            {
              entries: [
                {
                  label: t('machines.stop'),
                  icon: 'stop' as const,
                  destructive: true,
                  onSelect: () => {
                    ask(guest, 'stop')
                  },
                },
              ],
            },
          ]),
    ],
    dialog: asked && (
      <ConfirmDialog
        open
        onClose={() => {
          setAsked(undefined)
        }}
        title={t(`machines.ask.${asked.what}`, { name })}
        description={own ? t('machines.ownText', { name }) : t(`machines.askText.${asked.what}`)}
        confirm={t(`machines.${asked.what}`)}
        destructive={asked.what === 'stop' || Boolean(own)}
        {...(own && { typed: { text: name, label: t('users.typeName', { name }) } })}
        onConfirm={run}
      />
    ),
  }
}
