import type { Backup, BackupsView } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { openTasks } from '../../app/tasks/open'
import { sizeIn, useLocale } from '../../i18n/format'
import { call, callConfirmed } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Menu,
  Notice,
  Row,
  Section,
} from '../../ui'
import styles from './settings.module.css'

interface Asked {
  what: 'restore' | 'remove'
  backup: Backup
}

function AskDialog({ asked, onClose }: { asked: Asked | undefined; onClose: () => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [busy, setBusy] = useState(false)
  // While it fades away it still says what it said.
  const [last, setLast] = useState(asked)
  if (asked && asked !== last) setLast(asked)
  if (!last) return null
  const { what, backup } = last
  const { id, name } = backup
  const isRestore = what === 'restore'
  const confirm = async () => {
    setBusy(true)
    const worked = await attempt(t(`backup.${what}Failed`), async () => {
      const deed = { action: `backup.${what}`, object: id, typed: name } as const
      if (isRestore) {
        await callConfirmed(deed, 'POST', `/backups/${id}/restore`)
      } else {
        await callConfirmed(deed, 'DELETE', `/backups/${id}`)
        await askAgain('/backups')
      }
    })
    // After a restore the server is away for a moment, and then nobody is signed in any more.
    if (worked && isRestore) return
    setBusy(false)
    if (worked) onClose()
  }
  return (
    <ConfirmDialog
      open={asked !== undefined}
      onClose={onClose}
      title={t(`backup.${what}Ask`, { name })}
      description={t(`backup.${what}Text`)}
      confirm={t(`backup.${what}`)}
      destructive
      busy={busy}
      typed={{ text: name, label: t('users.typeName', { name }) }}
      onConfirm={() => void confirm()}
    />
  )
}

function Backups({ backups, folder, free, sameDisk, running }: BackupsView) {
  const { t } = useTranslation()
  const locale = useLocale()
  const owner = useViewer().role === 'owner'
  const [asked, setAsked] = useState<Asked>()
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <>
      {sameDisk && <Notice title={t('backup.sameDisk')} text={t('backup.sameDiskText')} />}
      <Section title={t('backup.all')} description={t('backup.allText')}>
        {backups.length === 0 ? (
          <EmptyState title={t('backup.none')} text={t('backup.noneText')} />
        ) : (
          <Card>
            {backups.map((backup) => {
              const { id, createdAt, reason, size, version } = backup
              const when = time.format(new Date(createdAt))
              return (
                <Row
                  key={id}
                  title={when}
                  description={`${t(`backup.reasons.${reason}`)}, ${t('backup.version', { version })}`}
                  value={sizeIn(locale, size)}
                  end={
                    <Menu
                      trigger={
                        <IconButton
                          icon="more-horizontal"
                          size="small"
                          label={t('backup.actions', { time: when })}
                        />
                      }
                      groups={[
                        {
                          entries: [
                            ...(owner
                              ? [
                                  {
                                    label: t('backup.restore'),
                                    icon: 'undo' as const,
                                    onSelect: () => {
                                      setAsked({ what: 'restore', backup })
                                    },
                                  },
                                ]
                              : []),
                            {
                              label: t('backup.remove'),
                              icon: 'trash' as const,
                              destructive: true,
                              onSelect: () => {
                                setAsked({ what: 'remove', backup })
                              },
                            },
                          ],
                        },
                      ]}
                    />
                  }
                />
              )
            })}
          </Card>
        )}
      </Section>
      <Section title={t('backup.place')} description={t('backup.key')}>
        <Card>
          <Row
            title={t('backup.folder')}
            description={<span className={styles.code}>{folder}</span>}
            {...(free > 0 && { value: t('backup.free', { size: sizeIn(locale, free) }) })}
          />
        </Card>
      </Section>
      {running !== null && (
        <p className="visuallyHidden" role="status">
          {t('backup.running')}
        </p>
      )}
      <AskDialog
        asked={asked}
        onClose={() => {
          setAsked(undefined)
        }}
      />
    </>
  )
}

/** Backups of Let There Be itself (docs/SECURITY.md section 14). */
export function BackupPage() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const view = useServer<BackupsView>('/backups')
  const running = view.data?.running ?? null
  const begin = () =>
    attempt(t('backup.notMade'), async () => {
      const { task } = await call<{ task: string }>('POST', '/backups')
      await askAgain('/backups', '/tasks')
      openTasks(task)
    })
  return (
    <Stage
      width="settings"
      title={t('settings.pages.backup')}
      description={t('backup.text')}
      actions={
        <Button
          look="primary"
          onClick={() => {
            if (running === null) void begin()
            else openTasks(running)
          }}
        >
          {t(running === null ? 'backup.now' : 'backup.running')}
        </Button>
      }
    >
      <Loaded from={view}>{(all) => <Backups {...all} />}</Loaded>
    </Stage>
  )
}
