import type { Release, UpdateView } from '@let-there-be/shared'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, useLocale } from '../../i18n/format'
import { call, callConfirmed } from '../../server/api'
import { reloadPages, useOutdated } from '../../server/live'
import { askAgain, useServer } from '../../server/queries'
import {
  Button,
  buttonClass,
  Card,
  ConfirmDialog,
  Notice,
  Row,
  Section,
  Status,
  Switch,
} from '../../ui'
import { CopyLine } from './CopyLine'

/** The machine takes a request at once. After a minute, nobody is listening. */
const patience = 1

function Next({ next, canInstall }: { next: Release; canInstall: boolean }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const owner = useViewer().role === 'owner'
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const { version, url, publishedAt } = next
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const install = async () => {
    setBusy(true)
    const worked = await attempt(t('update.notBegun'), async () => {
      const deed = { action: 'update.install', object: version } as const
      await callConfirmed(deed, 'POST', `/updates/${version}/install`)
      await askAgain('/updates')
    })
    setBusy(false)
    if (worked) setAsking(false)
  }
  return (
    <>
      <Row
        title={t('update.ready', { version })}
        description={
          owner
            ? t('update.published', { date: date.format(new Date(publishedAt)) })
            : t('update.onlyOwner')
        }
        end={
          <>
            <a className={buttonClass({})} href={url} target="_blank" rel="noopener noreferrer">
              {t('update.changes')}
            </a>
            {owner && canInstall && (
              <Button
                look="primary"
                onClick={() => {
                  setAsking(true)
                }}
              >
                {t('update.install')}
              </Button>
            )}
          </>
        }
      />
      <ConfirmDialog
        open={asking}
        onClose={() => {
          setAsking(false)
        }}
        title={t('update.ask', { version })}
        description={t('update.askText')}
        confirm={t('update.install')}
        busy={busy}
        onConfirm={() => void install()}
      />
    </>
  )
}

function Update({ current, next, watch, lookedAt, failed, canInstall, progress }: UpdateView) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const outdated = useOutdated()
  const [looking, setLooking] = useState(false)
  const busy = progress !== null && progress.state !== 'failed'
  // What the machine writes down, nobody tells the browser.
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => void askAgain('/updates'), 2000)
    return () => {
      clearInterval(timer)
    }
  }, [busy])
  // Whoever waits here for the new version gets its pages too.
  useEffect(() => {
    if (outdated) reloadPages()
  }, [outdated])

  const look = async () => {
    setLooking(true)
    await attempt(t('update.notLooked'), async () => {
      await call('POST', '/updates/look')
      await askAgain('/updates', '/alerts')
    })
    setLooking(false)
  }
  const isStuck = progress?.state === 'waiting' && minutesSince(progress.since) > patience
  const command = `let-there-be update ${progress?.version ?? next?.version ?? ''}`
  const last = failed
    ? t('update.noAnswer')
    : lookedAt === null
      ? t('update.neverLooked')
      : t('update.looked', { time: agoIn(locale, minutesSince(lookedAt)) })
  return (
    <>
      {progress?.state === 'failed' && (
        <Notice
          title={t('update.failed', { version: progress.version })}
          text={t(`update.problems.${progress.problem ?? 'stuck'}`)}
        />
      )}
      <Section title={t('update.version')}>
        <Card>
          <Row
            title={t('update.current', { version: current })}
            description={last}
            end={
              !next &&
              !busy && (
                <Button busy={looking} onClick={() => void look()}>
                  {t('update.look')}
                </Button>
              )
            }
          />
          {busy ? (
            <Row
              title={t('update.busy', { version: progress.version })}
              description={t(isStuck ? 'update.nobody' : 'update.busyText')}
              end={
                <Status
                  tone={isStuck ? 'warn' : 'ok'}
                  word={t(`tasks.states.${progress.state === 'waiting' ? 'waiting' : 'running'}`)}
                />
              }
            />
          ) : (
            next && <Next next={next} canInstall={canInstall} />
          )}
        </Card>
      </Section>
      {(isStuck || (next && !canInstall)) && (
        <Section title={t('update.byHand')} description={t('update.byHandText')}>
          <CopyLine label={t('update.command')} value={command} copied={t('update.copied')} />
        </Section>
      )}
      <Section title={t('update.looking')}>
        <Card>
          <Row
            title={t('update.watch')}
            description={t('update.watchText')}
            end={
              <Switch
                label={t('update.watch')}
                checked={watch}
                onChange={(on) =>
                  void attempt(t('networks.notChanged'), async () => {
                    await call('PATCH', '/updates', { watch: on })
                    await askAgain('/updates')
                  })
                }
              />
            }
          />
        </Card>
      </Section>
    </>
  )
}

/** Tells about a newer version, and installs it if an owner says so (D35). */
export function UpdatePage() {
  const { t } = useTranslation()
  return (
    <Stage width="settings" title={t('settings.pages.update')} description={t('update.text')}>
      <Loaded from={useServer<UpdateView>('/updates')}>{(view) => <Update {...view} />}</Loaded>
    </Stage>
  )
}
