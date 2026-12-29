import type { InternetChecks, Networks, NetworksView, Zone, ZoneChange } from '@let-there-be/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { useViewer } from '../../app/session'
import { Stage } from '../../app/shell'
import { durationIn, useLocale } from '../../i18n/format'
import { call, callConfirmed } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import {
  Button,
  buttonClass,
  Card,
  ConfirmDialog,
  cx,
  Dialog,
  Disclosure,
  Icon,
  Row,
  Section,
  Select,
  Status,
  Switch,
  TextArea,
} from '../../ui'
import styles from './settings.module.css'

const extras = ['dangerous', 'administration', 'consoles'] as const
const ownerWays = ['any', 'passkey', 'never'] as const
const hours = [1, 12, 24, 7 * 24, 30 * 24]

function useZoneChange() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  return (zone: Zone, change: ZoneChange) =>
    attempt(t('networks.notChanged'), async () => {
      await call('PATCH', `/networks/zones/${zone}`, change)
      await askAgain('/networks')
    })
}

/** One column of the table in docs/SECURITY.md section 2. Only owners change it. */
function ZoneRules({ zone, rules }: { zone: Zone; rules: Networks[Zone] }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const change = useZoneChange()
  const fixed = useViewer().role !== 'owner'
  const near = zone !== 'internet'
  // A number that nobody can choose here may still stand in the settings.
  const choices = [...new Set([...hours, rules.idleHours])].toSorted((one, other) => one - other)
  return (
    <>
      <Row
        title={t('users.factor')}
        description={t(near ? 'networks.factorNear' : 'networks.factorText')}
        end={
          <Switch
            label={t('networks.factorAlways', { zone: t(`networks.zones.${zone}`) })}
            checked={rules.secondFactor === 'always'}
            disabled={fixed || !near}
            onChange={(on) => void change(zone, { secondFactor: on ? 'always' : 'role' })}
          />
        }
      />
      {extras.map((extra) => (
        <Row
          key={extra}
          title={t(`networks.extras.${extra}`)}
          end={
            <Switch
              label={`${t(`networks.extras.${extra}`)}, ${t(`networks.zones.${zone}`)}`}
              checked={rules[extra]}
              disabled={fixed}
              onChange={(on) => void change(zone, { [extra]: on })}
            />
          }
        />
      ))}
      <Row
        title={t('networks.owner')}
        end={
          <Select
            label={`${t('networks.owner')}, ${t(`networks.zones.${zone}`)}`}
            hideLabel
            value={rules.ownerSignIn}
            disabled={fixed}
            onChange={(ownerSignIn) => void change(zone, { ownerSignIn })}
            options={ownerWays.map((value) => ({ value, label: t(`networks.ownerWays.${value}`) }))}
          />
        }
      />
      <Row
        title={t('networks.idle')}
        end={
          <Select
            label={`${t('networks.idle')}, ${t(`networks.zones.${zone}`)}`}
            hideLabel
            value={String(rules.idleHours)}
            disabled={fixed}
            onChange={(next) => void change(zone, { idleHours: Number(next) })}
            options={choices.map((value) => ({
              value: String(value),
              label: durationIn(locale, value * 60),
            }))}
          />
        }
      />
    </>
  )
}

function RangesDialog({
  zone,
  ranges,
  onClose,
}: {
  zone: 'home' | 'vpn'
  ranges: Networks['ranges']
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const [text, setText] = useState(ranges[zone].join('\n'))
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const name = t(`networks.zones.${zone}`)

  const save = async () => {
    setBusy(true)
    try {
      const lines = text.split(/[\s,]+/).filter(Boolean)
      await call('PATCH', '/networks/ranges', { ...ranges, [zone]: lines })
      await askAgain('/networks')
      onClose()
    } catch (problem) {
      setError(say(problem, { invalid: t('networks.rangeWrong') }))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('networks.rangesTitle', { zone: name })}
      description={t('networks.rangesText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button size="footer" look="primary" busy={busy} onClick={() => void save()}>
            {t('setup.save')}
          </Button>
        </>
      }
    >
      <TextArea
        label={t('networks.ranges')}
        help={t('networks.rangesHelp')}
        code
        spellCheck={false}
        value={text}
        error={error}
        onChange={(event) => {
          setText(event.target.value)
          setError(undefined)
        }}
      />
    </Dialog>
  )
}

function Checklist({ certificate, without, proxy, backup }: InternetChecks) {
  const { t } = useTranslation()
  const names = new Intl.ListFormat(useLocale(), { type: 'conjunction' }).format(without)
  const lines = [
    {
      id: 'certificate',
      good: certificate,
      text: t(`networks.checks.certificate.${certificate ? 'good' : 'open'}`),
    },
    {
      id: 'factors',
      good: without.length === 0,
      text:
        without.length === 0
          ? t('networks.checks.factors.good')
          : t('networks.factorsMissing', { names, count: without.length }),
    },
    { id: 'proxy', good: proxy, text: t(`networks.checks.proxy.${proxy ? 'good' : 'open'}`) },
    { id: 'backup', good: backup, text: t(`networks.checks.backup.${backup ? 'good' : 'open'}`) },
  ]
  return (
    <ul className={styles.checks}>
      {lines.map(({ id, good, text }) => (
        <li key={id}>
          <span className={cx(styles.sign, good ? styles.good : styles.open)}>
            <Icon name={good ? 'check' : 'warning-diamond'} size={16} />
          </span>
          <span>{text}</span>
          {id === 'factors' && !good && (
            <Link
              to="/settings/$page"
              params={{ page: 'users' }}
              className={buttonClass({ size: 'small' })}
            >
              {t('networks.showUsers')}
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}

function OpenDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [busy, setBusy] = useState(false)
  const checks = useServer<InternetChecks>('/networks/checks')
  const { data } = checks
  const ready = data && data.certificate && data.proxy && data.backup && data.without.length === 0
  const open = async () => {
    setBusy(true)
    const deed = { action: 'internet.open', object: '', typed: name } as const
    const worked = await attempt(t('networks.notChanged'), async () => {
      await callConfirmed(deed, 'PATCH', '/networks/zones/internet', { open: true })
      await askAgain('/networks')
    })
    setBusy(false)
    if (worked) onClose()
  }
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={t('networks.askTitle')}
      description={t('networks.askText')}
      confirm={t('networks.switchOn')}
      busy={busy}
      blocked={!ready}
      {...(ready && { typed: { text: name, label: t('users.typeName', { name }) } })}
      onConfirm={() => void open()}
    >
      <Loaded from={checks}>{(all) => <Checklist {...all} />}</Loaded>
    </ConfirmDialog>
  )
}

function Zones({ networks, here, name }: NetworksView) {
  const { t } = useTranslation()
  const change = useZoneChange()
  const owner = useViewer().role === 'owner'
  const [asking, setAsking] = useState<'internet' | 'home' | 'vpn'>()
  const { ranges, internet } = networks
  const close = () => {
    setAsking(undefined)
  }
  return (
    <>
      <Section title={t('networks.now')}>
        <Card>
          <Row
            icon="home"
            title={t('networks.here', {
              address: here.address,
              zone: t(`networks.zones.${here.zone}`),
            })}
          />
        </Card>
      </Section>
      {(['home', 'vpn'] as const).map((zone) => (
        <Section
          key={zone}
          title={t(`networks.zones.${zone}`)}
          description={t(`networks.${zone}Text`)}
        >
          <Card>
            <Row
              title={t('networks.ranges')}
              description={
                ranges[zone].length > 0 ? (
                  <span className={styles.code}>{ranges[zone].join(', ')}</span>
                ) : (
                  t('networks.noRanges')
                )
              }
              end={
                <Button
                  size="small"
                  aria-label={t('networks.changeRanges', { zone: t(`networks.zones.${zone}`) })}
                  onClick={() => {
                    setAsking(zone)
                  }}
                >
                  {t('networks.change')}
                </Button>
              }
            />
            {zone === 'vpn' && (
              <Row
                title={t('networks.allowVpn')}
                end={
                  <Switch
                    label={t('networks.allowVpn')}
                    checked={networks.vpn.open}
                    disabled={!owner}
                    onChange={(open) => void change('vpn', { open })}
                  />
                }
              />
            )}
          </Card>
          <Disclosure label={t('networks.allowed')}>
            <Card>
              <ZoneRules zone={zone} rules={networks[zone]} />
            </Card>
          </Disclosure>
        </Section>
      ))}
      <Section title={t('networks.zones.internet')} description={t('networks.internetText')}>
        <Card>
          <Row
            title={t('networks.allow')}
            description={t(internet.open ? 'networks.allowedText' : 'networks.allowText')}
            end={
              owner ? (
                <Switch
                  label={t('networks.allow')}
                  checked={internet.open}
                  onChange={(on) => {
                    if (on) setAsking('internet')
                    else void change('internet', { open: false })
                  }}
                />
              ) : (
                <Status tone="idle" word={t('networks.onlyOwners')} />
              )
            }
          />
          <ZoneRules zone="internet" rules={internet} />
        </Card>
      </Section>
      {asking === 'internet' && <OpenDialog name={name} onClose={close} />}
      {(asking === 'home' || asking === 'vpn') && (
        <RangesDialog zone={asking} ranges={ranges} onClose={close} />
      )}
    </>
  )
}

/** The three zones of docs/SECURITY.md section 2. */
export function NetworksPage() {
  const { t } = useTranslation()
  const view = useServer<NetworksView>('/networks')
  return (
    <Stage width="settings" title={t('settings.pages.networks')} description={t('networks.text')}>
      <Loaded from={view}>{(data) => <Zones {...data} />}</Loaded>
    </Stage>
  )
}
