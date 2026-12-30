import {
  type App,
  type AppChange,
  type AppSettings,
  type CheckedAddress,
  type TileSettings,
} from '@let-there-be/shared'
import { useNavigate, useParams } from '@tanstack/react-router'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppTile, shortAddress, useApps } from '../../app/apps'
import { categoryIds, type Category } from '../../app/categories'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { call, callConfirmed, refusal } from '../../server/api'
import { askAgain, useCatalogue, useServer } from '../../server/queries'
import {
  Button,
  Card,
  ConfirmDialog,
  Row,
  Section,
  Select,
  Sheet,
  SkeletonRows,
  Switch,
  TabPanel,
  Tabs,
  TextField,
  toast,
} from '../../ui'
import { settingsTabs } from '../../services/registry'
import { NotFoundPage } from '../errors/ErrorPages'
import { Abilities } from './Abilities'
import { AgentRow } from './AgentRow'
import { StateRow } from './AppPage'
import { AppRights } from './AppRights'
import styles from './apps.module.css'
import { useAddress } from './useAddress'

/** The type makes sure that the server takes them. */
const tileMinutes = [1, 5, 15, 60] as const satisfies TileSettings['minutes'][]

const tabs = ['connection', 'access', 'look', 'behaviour', 'abilities'] as const

async function changeApp(id: string, change: AppChange): Promise<void> {
  await call('PATCH', `/apps/${id}`, change)
  await askAgain('/apps')
}

/** Another address, or the same one with a new certificate: both are looked at first. */
function AddressSheet({ app, onClose }: { app: App; onClose: () => void }) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const { fields, text, busy, found, check, refuse } = useAddress(app.address)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    if (!found) return
    const { address, fingerprint, embeddable } = found
    setSaving(true)
    try {
      await changeApp(app.id, { address, fingerprint, embed: app.embed && embeddable })
      onClose()
      toast.done(t('appSettings.addressSaved', { name: app.name }))
    } catch (problem) {
      if (refusal(problem)) refuse(say(problem))
      setSaving(false)
    }
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('appSettings.changeAddress')}
      description={t('appSettings.changeAddressText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            type="submit"
            form="address"
            busy={busy || saving}
            disabled={!text.trim()}
          >
            {t(found ? 'appSettings.save' : 'connect.check')}
          </Button>
        </>
      }
    >
      <form
        id="address"
        className={styles.fields}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || saving || !text.trim()) return
          if (found) void save()
          else check()
        }}
      >
        {fields}
      </form>
    </Sheet>
  )
}

/** A text that is saved with its button, or with Enter. */
function SavedField({
  label,
  help,
  value,
  problem,
  onSave,
}: {
  label: string
  help?: string
  value: string
  /** What is wrong with it, or nothing. */
  problem: (text: string) => string | undefined
  onSave: (text: string) => Promise<unknown>
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(value)
  const [busy, setBusy] = useState(false)
  const error = problem(text)
  return (
    <form
      className={styles.saved}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (error || text === value) return
        setBusy(true)
        void onSave(text).finally(() => {
          setBusy(false)
        })
      }}
    >
      <TextField
        label={label}
        {...(help && { help })}
        value={text}
        error={error}
        onChange={(event) => {
          setText(event.target.value)
        }}
      />
      {text !== value && (
        <Button type="submit" look="primary" busy={busy} disabled={Boolean(error)}>
          {t('appSettings.save')}
        </Button>
      )}
    </form>
  )
}

const codes = (text: string): number[] =>
  text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)

/** The same page for every app (docs/SCREENS.md section 6). */
export function AppSettingsPage() {
  const { app: id } = useParams({ from: '/app/a/$app/settings' })
  const app = useApps().appOf(id)
  const settings = useServer<AppSettings>(`/apps/${id}/settings`)
  if (!app) return <NotFoundPage />
  return <Loaded from={settings}>{(data) => <Settings key={id} app={app} {...data} />}</Loaded>
}

function Settings({ app, fingerprint, settings, agent }: { app: App } & AppSettings) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { attempt } = useProblems()
  const catalogue = useCatalogue().data?.apps ?? []
  const own = settingsTabs[app.connector] ?? []
  const [tab, setTab] = useState<(typeof tabs)[number] | (typeof own)[number]['id']>('connection')
  const [asking, setAsking] = useState<'address' | 'disconnect'>()
  const [looking, setLooking] = useState(false)
  const { id, name, address, category, embed } = app
  const { expected = [], minutes = 1 } = settings as TileSettings
  const change = (next: AppChange) =>
    attempt(t('appSettings.notChanged', { name }), () => changeApp(id, next))
  const configure = (next: TileSettings) => {
    const all = { ...(expected.length > 0 && { expected }), minutes, ...next }
    return change({ settings: all.expected?.length === 0 ? { minutes: all.minutes } : all })
  }
  const close = () => {
    setAsking(undefined)
  }

  const setEmbed = async (wanted: boolean) => {
    if (!wanted) {
      await change({ embed: false })
      return
    }
    setLooking(true)
    await attempt(t('appSettings.notChanged', { name }), async () => {
      const body = { address, ...(fingerprint && { fingerprint }) }
      const { embeddable } = await call<CheckedAddress>('POST', '/apps/check', body)
      if (embeddable) await changeApp(id, { embed: true })
      else toast.failed(t('apps.notInside', { name }), t('apps.embedRefused'))
    })
    setLooking(false)
  }

  return (
    <Stage
      width="settings"
      title={t('appSettings.of', { name })}
      description={shortAddress(address)}
      actions={
        <Button onClick={() => void navigate({ to: '/a/$app', params: { app: id } })}>
          {t('apps.open', { name })}
        </Button>
      }
    >
      <Tabs
        label={t('appSettings.of', { name })}
        value={tab}
        onChange={setTab}
        tabs={[...tabs, ...own.map(({ id: one }) => one)].map((value) => ({
          value,
          label: t(`appSettings.tabs.${value}`),
        }))}
      >
        <TabPanel value="connection">
          <Card>
            <StateRow app={app} />
            <Row
              title={t('apps.address')}
              description={address}
              end={
                <Button
                  size="small"
                  onClick={() => {
                    setAsking('address')
                  }}
                >
                  {t('appSettings.change')}
                </Button>
              }
            />
            <Row
              title={t('appSettings.certificate')}
              description={
                fingerprint ? <span className={styles.fingerprint}>{fingerprint}</span> : undefined
              }
              value={t(
                address.startsWith('http:')
                  ? 'appSettings.noCertificate'
                  : fingerprint
                    ? 'appSettings.confirmed'
                    : 'appSettings.trusted',
              )}
            />
            {agent && <AgentRow app={app} agent={agent} />}
          </Card>
          <Card>
            <Row
              title={t('appSettings.disconnect')}
              description={t('appSettings.disconnectText')}
              end={
                <Button
                  size="small"
                  onClick={() => {
                    setAsking('disconnect')
                  }}
                >
                  {t('appSettings.disconnectName', { name })}
                </Button>
              }
            />
          </Card>
        </TabPanel>
        <TabPanel value="access">
          <Section title={t('apps.access')} description={t('appSettings.accessText')}>
            <AppRights app={id} name={name} />
          </Section>
        </TabPanel>
        <TabPanel value="look">
          <Section title={t('appSettings.tabs.look')} description={t('appSettings.lookText')}>
            <div className={styles.look}>
              <AppTile app={app} size="large" />
              <div className={styles.fields}>
                <SavedField
                  key={name}
                  label={t('apps.name')}
                  value={name}
                  problem={(text) => (text.trim() ? undefined : t('apps.nameMissing'))}
                  onSave={(text) => change({ name: text })}
                />
                <Select<Category>
                  label={t('apps.category')}
                  value={category}
                  onChange={(next) => void change({ category: next })}
                  options={categoryIds.map((value) => ({ value, label: t(`category.${value}`) }))}
                />
              </div>
            </div>
          </Section>
        </TabPanel>
        <TabPanel value="behaviour">
          <Section title={t('appSettings.tabs.behaviour')}>
            <Card>
              <Row
                title={t('apps.embed')}
                description={t('apps.embedText')}
                end={
                  <Switch
                    label={t('apps.embed')}
                    checked={embed}
                    disabled={looking}
                    onChange={(next) => void setEmbed(next)}
                  />
                }
              />
            </Card>
          </Section>
          {app.connector === 'tile' && (
            <Section title={t('appSettings.watching')} description={t('appSettings.watchingText')}>
              <div className={styles.fields}>
                <Select
                  label={t('appSettings.every')}
                  value={String(minutes)}
                  onChange={(next) =>
                    void configure({ minutes: Number(next) as (typeof tileMinutes)[number] })
                  }
                  options={tileMinutes.map((value) => ({
                    value: String(value),
                    label: t('appSettings.minutes', { count: value }),
                  }))}
                />
                <SavedField
                  key={expected.join()}
                  label={t('appSettings.expected')}
                  help={t('appSettings.expectedHelp')}
                  value={expected.join(', ')}
                  problem={(text) =>
                    codes(text).every((code) => Number.isInteger(code) && code >= 100 && code < 600)
                      ? undefined
                      : t('appSettings.expectedWrong')
                  }
                  onSave={(text) => configure({ expected: [...new Set(codes(text))] })}
                />
              </div>
            </Section>
          )}
        </TabPanel>
        <TabPanel value="abilities">
          <Section title={t('apps.can')}>
            <Card>
              <Abilities
                name={name}
                level={catalogue.find((entry) => entry.id === app.entry)?.level ?? 'tile'}
              />
            </Card>
          </Section>
        </TabPanel>
        {own.map(({ id: one, Tab }) => (
          <TabPanel key={one} value={one}>
            <Suspense fallback={<SkeletonRows />}>
              <Tab app={app} />
            </Suspense>
          </TabPanel>
        ))}
      </Tabs>
      {asking === 'address' && <AddressSheet app={app} onClose={close} />}
      <ConfirmDialog
        open={asking === 'disconnect'}
        onClose={close}
        title={t('appSettings.disconnectTitle', { name })}
        description={t('appSettings.disconnectText')}
        confirm={t('appSettings.disconnectName', { name })}
        destructive
        typed={{ text: name, label: t('users.typeName', { name }) }}
        onConfirm={() => {
          close()
          void attempt(t('appSettings.notChanged', { name }), async () => {
            const deed = { action: 'app.remove', object: id, typed: name } as const
            await callConfirmed(deed, 'DELETE', `/apps/${id}`)
            await navigate({ to: '/apps' })
            await askAgain('/apps')
            toast.done(t('appSettings.disconnected', { name }))
          })
        }}
      />
    </Stage>
  )
}
