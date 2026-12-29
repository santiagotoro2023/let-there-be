import { useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { categoryIds, type Category } from '../../app/categories'
import { Stage } from '../../app/shell'
import { agoIn, useLocale } from '../../i18n/format'
import { catalogue } from '../../sample/catalogue'
import { changeApp, disconnectApp, useHouse } from '../../sample/house'
import { changeRole, levels, usePeople, useRoles } from '../../sample/people'
import {
  Button,
  Card,
  ConfirmDialog,
  LogoTile,
  NumberField,
  Row,
  Section,
  Segmented,
  Select,
  Sheet,
  Status,
  Switch,
  TabPanel,
  Tabs,
  TextField,
  toast,
} from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { Abilities } from './Abilities'
import styles from './apps.module.css'

const tabs = ['connection', 'access', 'look', 'behaviour', 'abilities'] as const

/** A new key takes the place of the old one only after it was tested. */
function KeySheet({ name, onClose }: { name: string; onClose: () => void }) {
  const { t } = useTranslation()
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('appSettings.newKey')}
      description={t('appSettings.newKeyText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            busy={busy}
            disabled={!secret}
            onClick={() => {
              setBusy(true)
              window.setTimeout(() => {
                onClose()
                toast.done(t('appSettings.keyReplaced', { name }))
              }, 900)
            }}
          >
            {t('appSettings.testAndSave')}
          </Button>
        </>
      }
    >
      <TextField
        label={t('connect.key')}
        help={t('connect.keyHelp', { name })}
        type="password"
        autoComplete="off"
        value={secret}
        onChange={(event) => {
          setSecret(event.target.value)
        }}
      />
    </Sheet>
  )
}

/** The same page for every app (docs/SCREENS.md section 6). */
export function AppSettingsPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const { app: id } = useParams({ from: '/app/a/$app/settings' })
  const { appOf, problems } = useHouse()
  const rights = useRoles()
  const people = usePeople()
  const [tab, setTab] = useState<(typeof tabs)[number]>('connection')
  const [asking, setAsking] = useState<'key' | 'disconnect'>()
  const [shared, setShared] = useState(true)
  const [protect, setProtect] = useState(id === 'nginx' || id === 'adguard')
  const [alert, setAlert] = useState(true)
  const [refresh, setRefresh] = useState<number | null>(30)
  const app = appOf(id)
  if (!app) return <NotFoundPage />
  const { name, address, category } = app
  const silent = problems.some((one) => one.app === id && one.kind === 'silent')
  const close = () => {
    setAsking(undefined)
  }

  return (
    <Stage
      width="settings"
      title={t('appSettings.of', { name })}
      description={address}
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
        tabs={tabs.map((value) => ({ value, label: t(`appSettings.tabs.${value}`) }))}
      >
        <TabPanel value="connection">
          <Section title={t('appSettings.tabs.connection')}>
            <Card>
              <Row
                title={t('apps.state')}
                description={t('appSettings.checked', { time: agoIn(locale, silent ? 14 : 0) })}
                end={
                  <Status
                    tone={silent ? 'bad' : 'ok'}
                    word={silent ? t('state.silent') : t('state.running')}
                  />
                }
              />
              <Row title={t('apps.address')} value={`https://${address}`} />
              <Row title={t('appSettings.certificate')} value={t('appSettings.trusted')} />
              <Row
                title={t('connect.key')}
                description={t('appSettings.keyText')}
                end={
                  <Button
                    size="small"
                    onClick={() => {
                      setAsking('key')
                    }}
                  >
                    {t('appSettings.replace')}
                  </Button>
                }
              />
            </Card>
          </Section>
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
            <Card>
              {(['member', 'guest', 'family'] as const).map((who) => (
                <Row
                  key={who}
                  title={
                    who === 'family'
                      ? t('appSettings.group', { group: t('users.group.family') })
                      : t(`appSettings.everyone.${who}`)
                  }
                  description={people
                    .filter(({ role, groups }) =>
                      who === 'family' ? groups.includes('family') : role === who,
                    )
                    .map((person) => person.name)
                    .join(', ')}
                  end={
                    <Segmented
                      label={t(`appSettings.rightsOf.${who}`)}
                      value={rights[who][id] ?? 'none'}
                      onChange={(level) => {
                        changeRole(who, id, level)
                      }}
                      options={levels.map((value) => ({
                        value,
                        label: t(`roles.levels.${value}`),
                      }))}
                    />
                  }
                />
              ))}
            </Card>
          </Section>
          <Section title={t('appSettings.accounts')}>
            <Card>
              <Row
                title={t('appSettings.shared')}
                description={t(shared ? 'appSettings.sharedText' : 'appSettings.ownText', { name })}
                end={
                  <Switch label={t('appSettings.shared')} checked={shared} onChange={setShared} />
                }
              />
            </Card>
          </Section>
        </TabPanel>
        <TabPanel value="look">
          <Section title={t('appSettings.tabs.look')} description={t('appSettings.lookText')}>
            <div className={styles.look}>
              <LogoTile name={name || '?'} size="large" />
              <div className={styles.fields}>
                <TextField
                  label={t('apps.name')}
                  value={name}
                  error={name.trim() ? undefined : t('apps.nameMissing')}
                  onChange={(event) => {
                    changeApp(id, { name: event.target.value })
                  }}
                />
                <Select<Category>
                  label={t('apps.category')}
                  value={category}
                  onChange={(next) => {
                    changeApp(id, { category: next })
                  }}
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
                title={t('appSettings.alert')}
                description={t('appSettings.alertText')}
                end={<Switch label={t('appSettings.alert')} checked={alert} onChange={setAlert} />}
              />
              <Row
                title={t('appSettings.protect')}
                description={t('appSettings.protectText', { name })}
                end={
                  <Switch
                    label={t('appSettings.protect')}
                    checked={protect}
                    onChange={setProtect}
                  />
                }
              />
            </Card>
          </Section>
          <Section title={t('ui.advanced')}>
            <NumberField
              label={t('appSettings.refresh')}
              help={t('appSettings.refreshText')}
              unit={t('appSettings.seconds')}
              value={refresh}
              onChange={setRefresh}
              min={5}
              max={600}
            />
          </Section>
        </TabPanel>
        <TabPanel value="abilities">
          <Section title={t('apps.can')}>
            <Card>
              <Abilities
                name={name}
                level={catalogue.find((entry) => entry.id === id)?.level ?? 'tile'}
              />
            </Card>
          </Section>
        </TabPanel>
      </Tabs>
      {asking === 'key' && <KeySheet name={name} onClose={close} />}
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
          void navigate({ to: '/apps' })
          const undo = disconnectApp(id)
          toast.done(t('appSettings.disconnected', { name }), { undo })
        }}
      />
    </Stage>
  )
}
