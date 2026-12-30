import type { App, HostDiskHealth, HostEntry } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Button, ConfirmDialog, Row, Sheet, Status } from '../../ui'
import { actConfirmed, useRead } from '../service'
import { useEntryWords } from './entryWords'
import { useMachineActions } from './machines'
import styles from './proxmox.module.css'

const shown = ['model', 'serial', 'size', 'used', 'wearout'] as const
/** On these the host itself lives. */
const systems = ['BIOS boot', 'EFI', 'mounted', 'LVM']

/** What one disk says about itself, and a fresh start for one that is empty. */
export function DiskSheet({
  app,
  node,
  disk,
  mayChange,
  onClose,
}: {
  app: App
  node: string
  disk: HostEntry
  mayChange: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { follow } = useMachineActions(app)
  const { titleOf, say } = useEntryWords()
  const [asked, setAsked] = useState(false)
  const from = useRead<HostDiskHealth>(app, 'disk', { node, disk: disk.id })
  const { used } = disk.values
  const health = from.data?.health ?? ''
  const isFine = ['OK', 'PASSED'].includes(health)
  const isFailing = health === 'FAILED'
  return (
    <Sheet
      open
      onClose={onClose}
      title={disk.id}
      actions={
        <Button size="footer" onClick={onClose}>
          {t('ui.close')}
        </Button>
      }
    >
      <div className={styles.fields}>
        <div>
          {shown
            .filter((name) => disk.values[name])
            .map((name) => (
              <Row key={name} title={titleOf(name)} value={say('disks', name, disk.values[name])} />
            ))}
        </div>
        <Loaded from={from}>
          {({ text, values }) => (
            <>
              <Status
                tone={isFine ? 'ok' : isFailing ? 'bad' : 'idle'}
                word={t(
                  isFine
                    ? 'entries.disk.fine'
                    : isFailing
                      ? 'entries.disk.failing'
                      : 'entries.disk.silent',
                )}
              />
              {values.length > 0 && (
                <div>
                  {values.map((one) => (
                    <Row
                      key={one.name}
                      title={one.name.replaceAll('_', ' ')}
                      {...(one.failed && { description: t('entries.disk.beyond') })}
                      value={one.raw || one.value}
                    />
                  ))}
                </div>
              )}
              {text !== '' && <pre className={styles.change}>{text}</pre>}
            </>
          )}
        </Loaded>
        {!used && mayChange && (
          <div>
            <Button
              onClick={() => {
                setAsked(true)
              }}
            >
              {t('entries.disk.partition')}
            </Button>
          </div>
        )}
        {used && !systems.includes(used) && (
          <p className={styles.explain}>{t('entries.disk.wipe', { disk: disk.id })}</p>
        )}
      </div>
      {asked && (
        <ConfirmDialog
          open
          destructive
          onClose={() => {
            setAsked(false)
          }}
          title={t('entries.disk.ask', { disk: disk.id })}
          description={t('entries.askDiskText', { disk: disk.id })}
          typed={{ text: disk.id, label: t('users.typeName', { name: disk.id }) }}
          confirm={t('entries.disk.partition')}
          onConfirm={() => {
            setAsked(false)
            const deed = { action: 'disk.partition', object: disk.id, typed: disk.id }
            void follow(
              t('entries.failed.change', { name: disk.id }),
              t('entries.done.change', { name: disk.id }),
              () => actConfirmed(app, deed, { node, disk: disk.id }),
            )
          }}
        />
      )}
    </Sheet>
  )
}
